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

const AGENT_ID = '0x' + 'aa'.repeat(32);
const STATE_HASH_1 = '0x' + '11'.repeat(32);
const STATE_HASH_2 = '0x' + '22'.repeat(32);
const RECEIPT_HASH_1 = '0x' + '33'.repeat(32);
const RECEIPT_HASH_2 = '0x' + '44'.repeat(32);
const PROOF = '0x' + '55'.repeat(32);

function normalizeRecord(raw) {
  return Array.isArray(raw)
    ? {
        agentId: raw[0],
        stateHash: raw[1],
        computationEpoch: raw[2],
        timestamp: raw[3],
        attestor: raw[4],
        x402ReceiptHash: raw[5],
      }
    : raw;
}

test('verifier rotation preserves anchored records and switches subsequent checks for the same agent', async t => {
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
      name: 'Private verifier rotation history test',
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

    const verifierA = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const verifierB = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifierA.address]);

    const digest1 = await registry.read.computeAttestationDigest([AGENT_ID, STATE_HASH_1, 1n, RECEIPT_HASH_1]);
    let epoch1Snapshot;

    await t.test('anchors epoch 1 under verifier A and snapshots the record', async () => {
      const hash = await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH_1, 1n, RECEIPT_HASH_1, PROOF],
        { account: owner, gas: 500_000n },
      );
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      epoch1Snapshot = normalizeRecord(await registry.read.attestations([digest1]));
      assert.equal(epoch1Snapshot.agentId.toLowerCase(), AGENT_ID);
      assert.equal(epoch1Snapshot.stateHash.toLowerCase(), STATE_HASH_1);
      assert.equal(epoch1Snapshot.computationEpoch, 1n);
      assert.ok(epoch1Snapshot.timestamp > 0n);
      assert.equal(epoch1Snapshot.attestor.toLowerCase(), owner.toLowerCase());
      assert.equal(epoch1Snapshot.x402ReceiptHash.toLowerCase(), RECEIPT_HASH_1);
    });

    await t.test('rotating to rejecting verifier B preserves epoch 1 and rejects epoch 2 even while verifier A accepts', async () => {
      await publicClient.waitForTransactionReceipt({
        hash: await verifierB.write.setShouldPass([false], { account: owner }),
      });
      await publicClient.waitForTransactionReceipt({
        hash: await registry.write.setVerifier([verifierB.address], { account: owner }),
      });
      assert.equal(await verifierA.read.shouldPass(), true);
      assert.equal((await registry.read.verifier()).toLowerCase(), verifierB.address.toLowerCase());

      // Old record and latest epoch stay intact.
      assert.deepEqual(normalizeRecord(await registry.read.attestations([digest1])), epoch1Snapshot);
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 1n);

      // Next epoch for the same agent must consult verifier B (not A) and revert with InvalidProof().
      const invalidProofSelector = toFunctionSelector('InvalidProof()');
      await assert.rejects(
        provider.request({
          method: 'eth_call',
          params: [{
            from: owner,
            to: registry.address,
            data: encodeFunctionData({
              abi: registry.abi,
              functionName: 'anchorAttestation',
              args: [AGENT_ID, STATE_HASH_2, 2n, RECEIPT_HASH_2, PROOF],
            }),
          }, 'latest'],
        }),
        error => error.data === invalidProofSelector,
      );
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 1n);
      const events = await publicClient.getContractEvents({
        address: registry.address,
        abi: registry.abi,
        eventName: 'AttestationAnchored',
        fromBlock: 0n,
      });
      assert.equal(events.length, 1);
    });

    await t.test('re-enabling verifier B anchors epoch 2 while epoch 1 remains unchanged', async () => {
      await publicClient.waitForTransactionReceipt({
        hash: await verifierB.write.setShouldPass([true], { account: owner }),
      });
      const hash = await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH_2, 2n, RECEIPT_HASH_2, PROOF],
        { account: owner, gas: 500_000n },
      );
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([AGENT_ID]), 2n);
      assert.deepEqual(normalizeRecord(await registry.read.attestations([digest1])), epoch1Snapshot);

      const digest2 = await registry.read.computeAttestationDigest([AGENT_ID, STATE_HASH_2, 2n, RECEIPT_HASH_2]);
      const record2 = normalizeRecord(await registry.read.attestations([digest2]));
      assert.equal(record2.computationEpoch, 2n);
      assert.equal(record2.stateHash.toLowerCase(), STATE_HASH_2);
      assert.equal(record2.x402ReceiptHash.toLowerCase(), RECEIPT_HASH_2);
    });
  } finally {
    await provider.disconnect();
  }
});
