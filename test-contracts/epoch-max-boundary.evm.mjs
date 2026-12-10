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
  toFunctionSelector,
} from 'viem';

const MAX_EPOCH = 2n ** 256n - 1n;
const AGENT_ID = '0x' + '11'.repeat(32);
const STATE_HASH = '0x' + '22'.repeat(32);
const RECEIPT_HASH = '0x' + '33'.repeat(32);
const PROOF = '0x' + '44'.repeat(32);
const ZERO = '0x' + '00'.repeat(32);

test('the contract accepts the uint256 epoch maximum and rejects rollbacks below it', async t => {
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

    const callAnchor = (agentId, stateHash, epoch) => provider.request({
      method: 'eth_call',
      params: [{
        from: owner,
        to: registry.address,
        data: encodeFunctionData({
          abi: registry.abi,
          functionName: 'anchorAttestation',
          args: [agentId, stateHash, epoch, RECEIPT_HASH, PROOF],
        }),
      }, 'latest'],
    });

    await t.test('accepts and stores the maximum uint256 epoch', async () => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH, PROOF], { account: owner, gas: 500_000n }) });
      assert.equal(receipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), MAX_EPOCH);

      const digest = await registry.read.keppetAttestationDigest([AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      const timestamp = Array.isArray(record) ? record[3] : record.timestamp;
      assert.ok(timestamp > 0n);
    });

    await t.test('rejects max - 1 as a rollback and leaves the maximum in place', async () => {
      const expected = encodeErrorResult({
        abi: registry.abi, errorName: 'StaleComputationEpoch', args: [MAX_EPOCH - 1n, MAX_EPOCH],
      });
      await assert.rejects(callAnchor(AGENT_ID, STATE_HASH, MAX_EPOCH - 1n), error => error.data === expected);
      await assert.rejects(callAnchor(AGENT_ID, STATE_HASH, MAX_EPOCH), error => error.data === encodeErrorResult({
        abi: registry.abi, errorName: 'StaleComputationEpoch', args: [MAX_EPOCH, MAX_EPOCH],
      }));
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), MAX_EPOCH);
    });

    await t.test('zero sentinels are rejected before the epoch check', async () => {
      await assert.rejects(
        callAnchor(ZERO, STATE_HASH, MAX_EPOCH),
        error => error.data === toFunctionSelector('EmptyAgentId()')
      );
      await assert.rejects(
        callAnchor(AGENT_ID, ZERO, MAX_EPOCH),
        error => error.data === toFunctionSelector('EmptyStateHash()')
      );
      assert.equal(await registry.read.agentLatestEpoch([ZERO]), 0n);
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), MAX_EPOCH);
    });
  } finally {
    await provider.disconnect();
  }
});
