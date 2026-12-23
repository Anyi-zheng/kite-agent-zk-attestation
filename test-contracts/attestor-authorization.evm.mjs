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
  zeroAddress,
} from 'viem';

const STATE_HASH = '0x' + '22'.repeat(32);
const RECEIPT_HASH = '0x' + '33'.repeat(32);
const PROOF = '0x' + '44'.repeat(32);

test('attestation submission is bound to the registered agent operator', async t => {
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
    const [owner, operator, copier] = await wallet.getAddresses();
    const artifact = (file, name) => ({ abi: output.contracts[file][name].abi, bytecode: '0x' + output.contracts[file][name].evm.bytecode.object });
    const deploy = async (code, args = []) => {
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy(artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier'));
    const registry = await deploy(artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation'), [verifier.address]);
    const agent = pair => '0x' + pair.repeat(32);
    const expectedUnauthorized = toFunctionSelector('Unauthorized()');

    const callAnchor = (from, agentId, computationEpoch = 1n) => provider.request({
      method: 'eth_call',
      params: [{
        from,
        to: registry.address,
        data: encodeFunctionData({
          abi: registry.abi,
          functionName: 'anchorAttestation',
          args: [agentId, STATE_HASH, computationEpoch, RECEIPT_HASH, PROOF],
        }),
      }, 'latest'],
    });

    const writeAnchor = (account, agentId, computationEpoch = 1n) => registry.write.anchorAttestation(
      [agentId, STATE_HASH, computationEpoch, RECEIPT_HASH, PROOF],
      { account, gas: 500_000n }
    );

    const registerOperator = async (agentId, account, operatorAddress) => {
      const hash = await registry.write.setAgentOperator(
        [agentId, operatorAddress], { account, gas: 100_000n });
      return publicClient.waitForTransactionReceipt({ hash });
    };

    const storedAttestor = async (agentId, computationEpoch = 1n) => {
      const digest = await registry.read.keppetAttestationDigest([agentId, STATE_HASH, computationEpoch, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      return Array.isArray(record) ? record[4] : record.attestor;
    };

    await t.test('agents without an operator remain owner-only', async () => {
      const agentId = agent('11');
      await assert.rejects(callAnchor(copier, agentId), error => error.data === expectedUnauthorized);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n);

      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(owner, agentId) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(agentId)).toLowerCase(), owner.toLowerCase());
    });

    await t.test('only the owner registers an operator and other submitters are rejected', async () => {
      const agentId = agent('22');
      const data = encodeFunctionData({
        abi: registry.abi,
        functionName: 'setAgentOperator',
        args: [agentId, operator],
      });
      await assert.rejects(
        provider.request({ method: 'eth_call', params: [{ from: copier, to: registry.address, data }, 'latest'] }),
        error => error.data === expectedUnauthorized
      );
      assert.equal(await registry.read.agentOperator([agentId]), zeroAddress);

      assert.equal((await registerOperator(agentId, owner, operator)).status, 'success');
      assert.equal((await registry.read.agentOperator([agentId])).toLowerCase(), operator.toLowerCase());

      await assert.rejects(callAnchor(owner, agentId), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(copier, agentId), error => error.data === expectedUnauthorized);

      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operator, agentId) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(agentId)).toLowerCase(), operator.toLowerCase());
    });

    await t.test('a copier cannot submit a new epoch for a registered agent', async () => {
      const agentId = agent('22');
      await assert.rejects(callAnchor(copier, agentId, 2n), error => error.data === expectedUnauthorized);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);

      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operator, agentId, 2n) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(agentId, 2n)).toLowerCase(), operator.toLowerCase());
    });

    await t.test('clearing the operator returns the agent to owner-only submission', async () => {
      const agentId = agent('33');
      await registerOperator(agentId, owner, operator);
      await registerOperator(agentId, owner, zeroAddress);
      assert.equal(await registry.read.agentOperator([agentId]), zeroAddress);

      await assert.rejects(callAnchor(operator, agentId), error => error.data === expectedUnauthorized);
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(owner, agentId) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(agentId)).toLowerCase(), owner.toLowerCase());
    });

    await t.test('rejects operator registration for the reserved zero agent ID', async () => {
      const zeroAgent = '0x' + '00'.repeat(32);
      const data = encodeFunctionData({
        abi: registry.abi,
        functionName: 'setAgentOperator',
        args: [zeroAgent, operator],
      });
      const expectedEmptyAgentId = toFunctionSelector('EmptyAgentId()');
      await assert.rejects(
        provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address, data }, 'latest'] }),
        error => error.data === expectedEmptyAgentId
      );
      assert.equal(await registry.read.agentOperator([zeroAgent]), zeroAddress);
    });
  } finally {
    await provider.disconnect();
  }
});
