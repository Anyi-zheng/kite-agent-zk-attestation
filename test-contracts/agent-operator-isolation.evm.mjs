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

const STATE_HASH = '0x' + '11'.repeat(32);
const RECEIPT_HASH = '0x' + '22'.repeat(32);
const PROOF = '0x' + '44'.repeat(32);

test('agent operator registrations stay isolated per agent', async t => {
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
    const [owner, operatorA, operatorB, outsider] = await wallet.getAddresses();
    const artifact = (file, name) => ({ abi: output.contracts[file][name].abi, bytecode: '0x' + output.contracts[file][name].evm.bytecode.object });
    const deploy = async (code, args = []) => {
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy(artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier'));
    const registry = await deploy(artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation'), [verifier.address]);
    const agentA = '0x' + 'aa'.repeat(32);
    const agentB = '0x' + 'bb'.repeat(32);
    const expectedUnauthorized = toFunctionSelector('Unauthorized()');

    const registerOperator = async (agentId, operatorAddress) => {
      const hash = await registry.write.setAgentOperator(
        [agentId, operatorAddress], { account: owner, gas: 100_000n });
      return publicClient.waitForTransactionReceipt({ hash });
    };
    const callAnchor = (from, agentId, computationEpoch) => provider.request({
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
    const writeAnchor = (account, agentId, computationEpoch) => registry.write.anchorAttestation(
      [agentId, STATE_HASH, computationEpoch, RECEIPT_HASH, PROOF],
      { account, gas: 500_000n }
    );
    const storedAttestor = async (agentId, computationEpoch) => {
      const digest = await registry.read.keppetAttestationDigest([agentId, STATE_HASH, computationEpoch, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      return Array.isArray(record) ? record[4] : record.attestor;
    };

    await t.test('registering an operator for one agent does not alter another agent', async () => {
      assert.equal((await registerOperator(agentA, operatorA)).status, 'success');
      assert.equal((await registry.read.agentOperator([agentA])).toLowerCase(), operatorA.toLowerCase());
      assert.equal(await registry.read.agentOperator([agentB]), zeroAddress);

      assert.equal((await registerOperator(agentB, operatorB)).status, 'success');
      assert.equal((await registry.read.agentOperator([agentA])).toLowerCase(), operatorA.toLowerCase());
      assert.equal((await registry.read.agentOperator([agentB])).toLowerCase(), operatorB.toLowerCase());
    });

    await t.test('each operator is rejected for the other agent and outsiders', async () => {
      await assert.rejects(callAnchor(operatorA, agentB, 1n), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(operatorB, agentA, 1n), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(outsider, agentA, 1n), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(outsider, agentB, 1n), error => error.data === expectedUnauthorized);
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 0n);
      assert.equal(await registry.read.agentLatestEpoch([agentB]), 0n);
    });

    await t.test('each operator anchors only its agent with independent epoch progress', async () => {
      const first = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operatorA, agentA, 5n) });
      assert.equal(first.status, 'success');
      assert.equal((await storedAttestor(agentA, 5n)).toLowerCase(), operatorA.toLowerCase());
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 5n);
      assert.equal(await registry.read.agentLatestEpoch([agentB]), 0n);

      const second = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operatorB, agentB, 1n) });
      assert.equal(second.status, 'success');
      assert.equal((await storedAttestor(agentB, 1n)).toLowerCase(), operatorB.toLowerCase());
      assert.equal(await registry.read.agentLatestEpoch([agentB]), 1n);
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 5n);

      await assert.rejects(callAnchor(operatorA, agentB, 2n), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(operatorB, agentA, 6n), error => error.data === expectedUnauthorized);
    });

    await t.test('clearing one agent operator preserves the other agent authority', async () => {
      assert.equal((await registerOperator(agentA, zeroAddress)).status, 'success');
      assert.equal(await registry.read.agentOperator([agentA]), zeroAddress);
      assert.equal((await registry.read.agentOperator([agentB])).toLowerCase(), operatorB.toLowerCase());

      await assert.rejects(callAnchor(operatorA, agentA, 6n), error => error.data === expectedUnauthorized);
      const next = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operatorB, agentB, 2n) });
      assert.equal(next.status, 'success');
      assert.equal((await storedAttestor(agentB, 2n)).toLowerCase(), operatorB.toLowerCase());
      assert.equal(await registry.read.agentLatestEpoch([agentB]), 2n);
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 5n);
    });
  } finally {
    await provider.disconnect();
  }
});
