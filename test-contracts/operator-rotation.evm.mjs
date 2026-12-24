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

test('operator updates emit rotation events and switch anchor authority', async t => {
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
    const [owner, operator1, operator2] = await wallet.getAddresses();
    const artifact = (file, name) => ({ abi: output.contracts[file][name].abi, bytecode: '0x' + output.contracts[file][name].evm.bytecode.object });
    const deploy = async (code, args = []) => {
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy(artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier'));
    const registry = await deploy(artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation'), [verifier.address]);
    const agentId = '0x' + '77'.repeat(32);
    const expectedUnauthorized = toFunctionSelector('Unauthorized()');

    const registerOperator = async operatorAddress => {
      const hash = await registry.write.setAgentOperator(
        [agentId, operatorAddress], { account: owner, gas: 100_000n });
      return publicClient.waitForTransactionReceipt({ hash });
    };
    const callAnchor = (from, computationEpoch) => provider.request({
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
    const writeAnchor = (account, computationEpoch) => registry.write.anchorAttestation(
      [agentId, STATE_HASH, computationEpoch, RECEIPT_HASH, PROOF],
      { account, gas: 500_000n }
    );
    const storedAttestor = async computationEpoch => {
      const digest = await registry.read.keppetAttestationDigest([agentId, STATE_HASH, computationEpoch, RECEIPT_HASH]);
      const record = await registry.read.attestations([digest]);
      return Array.isArray(record) ? record[4] : record.attestor;
    };

    await t.test('records the previous and new operator on registration and rotation', async () => {
      assert.equal((await registerOperator(operator1)).status, 'success');
      assert.equal((await registerOperator(operator2)).status, 'success');

      const events = await publicClient.getContractEvents({
        address: registry.address, abi: registry.abi, eventName: 'AgentOperatorUpdated', fromBlock: 0n,
      });
      assert.deepEqual(events.map(e => [
        e.args.agentId.toLowerCase(),
        e.args.previousOperator.toLowerCase(),
        e.args.newOperator.toLowerCase(),
      ]), [
        [agentId, zeroAddress.toLowerCase(), operator1.toLowerCase()],
        [agentId, operator1.toLowerCase(), operator2.toLowerCase()],
      ]);
    });

    await t.test('only the rotated operator can anchor until the registration is cleared', async () => {
      await assert.rejects(callAnchor(operator1, 1n), error => error.data === expectedUnauthorized);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n);

      const first = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(operator2, 1n) });
      assert.equal(first.status, 'success');
      assert.equal((await storedAttestor(1n)).toLowerCase(), operator2.toLowerCase());
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);

      assert.equal((await registerOperator(zeroAddress)).status, 'success');
      await assert.rejects(callAnchor(operator2, 2n), error => error.data === expectedUnauthorized);
      const second = await publicClient.waitForTransactionReceipt({ hash: await writeAnchor(owner, 2n) });
      assert.equal(second.status, 'success');
      assert.equal((await storedAttestor(2n)).toLowerCase(), owner.toLowerCase());
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 2n);

      const events = await publicClient.getContractEvents({
        address: registry.address, abi: registry.abi, eventName: 'AgentOperatorUpdated', fromBlock: 0n,
      });
      const cleared = events[2].args;
      assert.equal(cleared.previousOperator.toLowerCase(), operator2.toLowerCase());
      assert.equal(cleared.newOperator.toLowerCase(), zeroAddress.toLowerCase());
    });
  } finally {
    await provider.disconnect();
  }
});
