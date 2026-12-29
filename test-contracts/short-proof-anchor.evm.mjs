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
  encodeFunctionData,
  getContract,
  toFunctionSelector,
} from 'viem';

const AGENT_ID = '0x' + '11'.repeat(32);
const STATE_HASH = '0x' + '22'.repeat(32);
const RECEIPT_HASH = '0x' + '33'.repeat(32);
const VALID_PROOF = '0x' + '44'.repeat(32);

test('short proofs revert with InvalidProof in anchorAttestation without consuming the epoch', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  // Isolated in-process EVM with deterministic test accounts; never touches live RPC or funds.
  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 1337, hardfork: 'shanghai' },
    wallet: { deterministic: true },
  });
  try {
    const chain = defineChain({
      id: 1337,
      name: 'Private short-proof anchor test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = output.contracts[file][name];
      const hash = await wallet.deployContract({
        abi,
        bytecode: '0x' + evm.bytecode.object,
        args,
        account: owner,
        gas: 3_000_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);
    const invalidProofSelector = toFunctionSelector('InvalidProof()');

    const callAnchor = (zkProof, epoch = 1n) => provider.request({
      method: 'eth_call',
      params: [{
        from: owner,
        to: registry.address,
        data: encodeFunctionData({
          abi: registry.abi,
          functionName: 'anchorAttestation',
          args: [AGENT_ID, STATE_HASH, epoch, RECEIPT_HASH, zkProof],
        }),
      }, 'latest'],
    });

    await t.test('empty and 31-byte proofs revert with InvalidProof and leave state untouched', async () => {
      for (const shortProof of ['0x', '0x' + '44'.repeat(31)]) {
        await assert.rejects(
          callAnchor(shortProof, 1n),
          error => error.data === invalidProofSelector,
        );
      }
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 0n);
      const digest = await registry.read.computeAttestationDigest([AGENT_ID, STATE_HASH, 1n, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      const timestamp = Array.isArray(record) ? record[3] : record.timestamp;
      assert.equal(timestamp, 0n);
      const events = await publicClient.getContractEvents({
        address: registry.address,
        abi: registry.abi,
        eventName: 'AttestationAnchored',
        fromBlock: 0n,
      });
      assert.equal(events.length, 0);
    });

    await t.test('retrying the same epoch with a 32-byte proof succeeds', async () => {
      const hash = await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH, 1n, RECEIPT_HASH, VALID_PROOF],
        { account: owner, gas: 500_000n },
      );
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 1n);
      const digest = await registry.read.computeAttestationDigest([AGENT_ID, STATE_HASH, 1n, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      const timestamp = Array.isArray(record) ? record[3] : record.timestamp;
      assert.ok(timestamp > 0n);
    });
  } finally {
    await provider.disconnect();
  }
});
