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

test('failed anchors revert with precise errors and leave registry state untouched', async t => {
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
    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);

    // Compare the raw revert data so an unrelated revert cannot satisfy a test.
    const callAnchor = (epoch) => provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
      data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation', args: [agentId, stateHash, epoch, receiptHash, proof] }) }, 'latest'] });

    const anchoredEventCount = async () => (await publicClient.getContractEvents({
      address: registry.address,
      abi: registry.abi,
      eventName: 'AttestationAnchored',
      fromBlock: 0n,
    })).length;

    const anchored = await publicClient.waitForTransactionReceipt({ hash: await registry.write.anchorAttestation(
      [agentId, stateHash, 1n, receiptHash, proof], { account: owner, gas: 500_000n }) });
    assert.equal(anchored.status, 'success');
    assert.equal(await anchoredEventCount(), 1);

    await t.test('a verifier rejection surfaces as InvalidProof and writes no record', async () => {
      await publicClient.waitForTransactionReceipt({ hash: await verifier.write.setShouldPass([false], { account: owner }) });
      const expected = toFunctionSelector('InvalidProof()');
      await assert.rejects(callAnchor(2n), error => error.data === expected);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);
      const digest = await registry.read.keppetAttestationDigest([agentId, stateHash, 2n, receiptHash]);
      const raw = await registry.read.attestations([digest]);
      const timestamp = Array.isArray(raw) ? raw[3] : raw.timestamp;
      assert.equal(timestamp, 0n);
      assert.equal(await anchoredEventCount(), 1);
      await publicClient.waitForTransactionReceipt({ hash: await verifier.write.setShouldPass([true], { account: owner }) });
    });

    await t.test('a duplicate epoch reverts with the provided and current values', async () => {
      const expected = encodeErrorResult({ abi: registry.abi, errorName: 'StaleComputationEpoch', args: [1n, 1n] });
      await assert.rejects(callAnchor(1n), error => error.data === expected);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);
    });

    await t.test('a rollback below the stored epoch reports both values', async () => {
      const expected = encodeErrorResult({ abi: registry.abi, errorName: 'StaleComputationEpoch', args: [0n, 1n] });
      await assert.rejects(callAnchor(0n), error => error.data === expected);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);
      assert.equal(await anchoredEventCount(), 1);
    });

    await t.test('failed attempts do not consume the next valid epoch', async () => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await registry.write.anchorAttestation(
        [agentId, stateHash, 2n, receiptHash, proof], { account: owner, gas: 500_000n }) });
      assert.equal(receipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 2n);
      assert.equal(await anchoredEventCount(), 2);
    });
  } finally {
    await provider.disconnect();
  }
});
