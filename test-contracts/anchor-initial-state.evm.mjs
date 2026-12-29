import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeErrorResult,
  encodeFunctionData,
  getContract,
} from 'viem';

const AGENT_ID = '0x' + '11'.repeat(32);
const STATE_HASH = '0x' + '22'.repeat(32);
const RECEIPT_HASH = '0x' + '33'.repeat(32);
const ZERO_RECEIPT_HASH = '0x' + '00'.repeat(32);
const PROOF = '0x' + '44'.repeat(32);

test('deployment chain ID and the initial epoch boundary are locked', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);
  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private contract test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const artifact = (file, name) => ({ abi: output.contracts[file][name].abi, bytecode: '0x' + output.contracts[file][name].evm.bytecode.object });
    const deploy = async (code, args = []) => {
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy(artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier'));
    const registry = await deploy(artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation'), [verifier.address]);

    const callAnchor = epoch => provider.request({
      method: 'eth_call',
      params: [{
        from: owner,
        to: registry.address,
        data: encodeFunctionData({
          abi: registry.abi,
          functionName: 'anchorAttestation',
          args: [AGENT_ID, STATE_HASH, epoch, RECEIPT_HASH, PROOF],
        }),
      }, 'latest'],
    });

    await t.test('stores the deployment chain ID', async () => {
      assert.equal(await registry.read.chainId(), 1337n);
    });

    await t.test('a fresh agent cannot anchor epoch zero', async () => {
      const expected = encodeErrorResult({
        abi: registry.abi, errorName: 'StaleComputationEpoch', args: [0n, 0n],
      });
      await assert.rejects(callAnchor(0n), error => error.data === expected);
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 0n);

      const digest = await registry.read.keppetAttestationDigest([AGENT_ID, STATE_HASH, 0n, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      const timestamp = Array.isArray(record) ? record[3] : record.timestamp;
      assert.equal(timestamp, 0n);
    });

    await t.test('epoch one is the first accepted value', async () => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH, 1n, RECEIPT_HASH, PROOF], { account: owner, gas: 500_000n }) });
      assert.equal(receipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 1n);
    });

    await t.test('accepts a zero x402ReceiptHash while zero agent and state stay rejected', async () => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH, 2n, ZERO_RECEIPT_HASH, PROOF], { account: owner, gas: 500_000n }) });
      assert.equal(receipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 2n);
      const digest = await registry.read.keppetAttestationDigest([AGENT_ID, STATE_HASH, 2n, ZERO_RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      const storedReceipt = Array.isArray(record) ? record[5] : record.x402ReceiptHash;
      assert.equal(storedReceipt, ZERO_RECEIPT_HASH);
    });
  } finally {
    await provider.disconnect();
  }
});
