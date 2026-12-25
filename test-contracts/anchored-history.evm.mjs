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
  parseEventLogs,
} from 'viem';

test('multiple epochs keep separate anchored records and stale replays change nothing', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private anchored history test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = output.contracts[file][name];
      const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };
    const verifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);

    const agentId = '0x' + '11'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const stateHash1 = '0x' + '22'.repeat(32);
    const receiptHash1 = '0x' + '33'.repeat(32);
    const stateHash2 = '0x' + '55'.repeat(32);
    const receiptHash2 = '0x' + '66'.repeat(32);

    const normalizeRecord = raw => Array.isArray(raw)
      ? { agentId: raw[0], stateHash: raw[1], computationEpoch: raw[2], timestamp: raw[3], attestor: raw[4], x402ReceiptHash: raw[5] }
      : raw;
    const readRecord = async digest => normalizeRecord(await registry.read.attestations([digest]));
    const anchor = async (stateHash, epoch, receiptHash, account = owner) => {
      const hash = await registry.write.anchorAttestation(
        [agentId, stateHash, epoch, receiptHash, proof], { account, gas: 500_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return receipt;
    };
    const anchorEvents = async () => publicClient.getContractEvents({
      address: registry.address, abi: registry.abi, eventName: 'AttestationAnchored', fromBlock: 0n,
    });

    await t.test('each accepted epoch keeps its own digest, event, record and timestamp', async () => {
      const receipt1 = await anchor(stateHash1, 1n, receiptHash1);
      const block1 = await publicClient.getBlock({ blockNumber: receipt1.blockNumber });
      const [event1] = parseEventLogs({ abi: registry.abi, logs: receipt1.logs, eventName: 'AttestationAnchored' });
      const digest1 = event1.args.attestationHash;
      assert.equal(digest1, await registry.read.keppetAttestationDigest([agentId, stateHash1, 1n, receiptHash1]));
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);

      const receipt2 = await anchor(stateHash2, 2n, receiptHash2);
      const block2 = await publicClient.getBlock({ blockNumber: receipt2.blockNumber });
      const [event2] = parseEventLogs({ abi: registry.abi, logs: receipt2.logs, eventName: 'AttestationAnchored' });
      const digest2 = event2.args.attestationHash;
      assert.equal(digest2, await registry.read.keppetAttestationDigest([agentId, stateHash2, 2n, receiptHash2]));
      assert.notEqual(digest2, digest1);
      assert.equal(event2.args.computationEpoch, 2n);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 2n);
      assert.ok(block2.timestamp >= block1.timestamp);

      const record1 = await readRecord(digest1);
      assert.equal(record1.agentId.toLowerCase(), agentId);
      assert.equal(record1.stateHash.toLowerCase(), stateHash1);
      assert.equal(record1.computationEpoch, 1n);
      assert.equal(record1.timestamp, block1.timestamp);
      assert.equal(record1.attestor.toLowerCase(), owner.toLowerCase());
      assert.equal(record1.x402ReceiptHash.toLowerCase(), receiptHash1);

      const record2 = await readRecord(digest2);
      assert.equal(record2.stateHash.toLowerCase(), stateHash2);
      assert.equal(record2.computationEpoch, 2n);
      assert.equal(record2.timestamp, block2.timestamp);
      assert.equal(record2.x402ReceiptHash.toLowerCase(), receiptHash2);
      assert.equal((await anchorEvents()).length, 2);
    });

    await t.test('a stale replay reverts with exact data and leaves all historical records intact', async () => {
      const digest1 = await registry.read.keppetAttestationDigest([agentId, stateHash1, 1n, receiptHash1]);
      const digest2 = await registry.read.keppetAttestationDigest([agentId, stateHash2, 2n, receiptHash2]);
      const before1 = await readRecord(digest1);
      const before2 = await readRecord(digest2);
      const rejectedStateHash = '0x' + '77'.repeat(32);
      const rejectedReceiptHash = '0x' + '88'.repeat(32);
      const expected = encodeErrorResult({
        abi: registry.abi, errorName: 'StaleComputationEpoch', args: [1n, 2n],
      });

      await assert.rejects(
        provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
          data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation',
            args: [agentId, rejectedStateHash, 1n, rejectedReceiptHash, proof] }) }, 'latest'] }),
        error => error.data === expected
      );

      assert.equal(await registry.read.agentLatestEpoch([agentId]), 2n);
      assert.deepEqual(await readRecord(digest1), before1);
      assert.deepEqual(await readRecord(digest2), before2);
      const rejectedDigest = await registry.read.keppetAttestationDigest([agentId, rejectedStateHash, 1n, rejectedReceiptHash]);
      assert.equal((await readRecord(rejectedDigest)).timestamp, 0n);
      assert.equal((await anchorEvents()).length, 2);
    });
  } finally {
    await provider.disconnect();
  }
});
