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

test('registered agent operators keep authority across ownership transfer', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);
  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private ownership operator test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, operator, newOwner, outsider] = await wallet.getAddresses();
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

    const setOperator = (account, agentId, operatorAddress) => registry.write.setAgentOperator(
      [agentId, operatorAddress], { account, gas: 100_000n });

    const callSetOperator = (from, agentId, operatorAddress) => provider.request({
      method: 'eth_call',
      params: [{
        from,
        to: registry.address,
        data: encodeFunctionData({ abi: registry.abi, functionName: 'setAgentOperator', args: [agentId, operatorAddress] }),
      }, 'latest'],
    });

    const storedAttestor = async (agentId, computationEpoch = 1n) => {
      const digest = await registry.read.keppetAttestationDigest([agentId, STATE_HASH, computationEpoch, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      return Array.isArray(record) ? record[4] : record.attestor;
    };

    const operatorAgent = agent('44');
    await publicClient.waitForTransactionReceipt({ hash: await setOperator(owner, operatorAgent, operator) });
    assert.equal((await registry.read.agentOperator([operatorAgent])).toLowerCase(), operator.toLowerCase());
    await publicClient.waitForTransactionReceipt({ hash: await registry.write.transferOwnership([newOwner], { account: owner }) });

    await t.test('the previous owner keeps rights until the new owner accepts', async () => {
      const candidateAgent = agent('77');
      await assert.rejects(
        callSetOperator(newOwner, candidateAgent, outsider),
        error => error.data === expectedUnauthorized
      );
      assert.equal(await registry.read.agentOperator([candidateAgent]), zeroAddress);
      await publicClient.waitForTransactionReceipt({ hash: await registry.write.acceptOwnership({ account: newOwner }) });
      assert.equal((await registry.read.owner()).toLowerCase(), newOwner.toLowerCase());
      assert.equal(await registry.read.pendingOwner(), zeroAddress);
    });

    await t.test('a registered operator keeps anchoring after the ownership transfer', async () => {
      await assert.rejects(callAnchor(owner, operatorAgent), error => error.data === expectedUnauthorized);
      await assert.rejects(callAnchor(outsider, operatorAgent), error => error.data === expectedUnauthorized);

      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operator, operatorAgent) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(operatorAgent)).toLowerCase(), operator.toLowerCase());

      await assert.rejects(callAnchor(owner, operatorAgent, 2n), error => error.data === expectedUnauthorized);
      const next = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operator, operatorAgent, 2n) });
      assert.equal(next.status, 'success');
      assert.equal((await storedAttestor(operatorAgent, 2n)).toLowerCase(), operator.toLowerCase());
    });

    await t.test('the new owner gains owner-only anchoring and operator administration', async () => {
      const ownerOnlyAgent = agent('55');
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(newOwner, ownerOnlyAgent) });
      assert.equal(receipt.status, 'success');
      assert.equal((await storedAttestor(ownerOnlyAgent)).toLowerCase(), newOwner.toLowerCase());
      await assert.rejects(callAnchor(owner, ownerOnlyAgent), error => error.data === expectedUnauthorized);

      const delegatedAgent = agent('66');
      await assert.rejects(
        callSetOperator(owner, delegatedAgent, outsider),
        error => error.data === expectedUnauthorized
      );
      await publicClient.waitForTransactionReceipt({ hash: await setOperator(newOwner, delegatedAgent, outsider) });
      assert.equal((await registry.read.agentOperator([delegatedAgent])).toLowerCase(), outsider.toLowerCase());

      const delegated = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(outsider, delegatedAgent) });
      assert.equal(delegated.status, 'success');
      assert.equal((await storedAttestor(delegatedAgent)).toLowerCase(), outsider.toLowerCase());

      await publicClient.waitForTransactionReceipt({ hash: await setOperator(newOwner, delegatedAgent, zeroAddress) });
      await assert.rejects(callAnchor(outsider, delegatedAgent, 2n), error => error.data === expectedUnauthorized);
      const reclaimed = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(newOwner, delegatedAgent, 2n) });
      assert.equal(reclaimed.status, 'success');
      assert.equal((await storedAttestor(delegatedAgent, 2n)).toLowerCase(), newOwner.toLowerCase());
    });
  } finally {
    await provider.disconnect();
  }
});
