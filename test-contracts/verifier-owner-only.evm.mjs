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
  parseEventLogs,
  toFunctionSelector,
} from 'viem';

test('only the current owner can update the verifier on a private EVM', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const compiled = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((compiled.errors ?? []).filter(error => error.severity === 'error'), []);

  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private verifier owner test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, other] = await wallet.getAddresses();

    const deploy = async (file, name, args = []) => {
      const { abi, evm } = compiled.contracts[file][name];
      const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const replacement = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);

    const setVerifierCall = (from, address) => provider.request({
      method: 'eth_call',
      params: [{
        from,
        to: registry.address,
        data: encodeFunctionData({ abi: registry.abi, functionName: 'setVerifier', args: [address] }),
      }, 'latest'],
    });
    const expectedUnauthorized = toFunctionSelector('Unauthorized()');
    const verifierEvents = () => publicClient.getContractEvents({
      address: registry.address, abi: registry.abi, eventName: 'VerifierUpdated', fromBlock: 0n,
    });

    await t.test('a non-owner update reverts with Unauthorized and preserves verifier state and events', async () => {
      await assert.rejects(setVerifierCall(other, replacement.address), error => error.data === expectedUnauthorized);
      assert.equal((await registry.read.verifier()).toLowerCase(), verifier.address.toLowerCase());
      const events = await verifierEvents();
      assert.equal(events.length, 1);
      assert.equal(events[0].args.newVerifier.toLowerCase(), verifier.address.toLowerCase());
    });

    await t.test('after an ownership transfer the old owner loses update authority', async () => {
      const transferred = await publicClient.waitForTransactionReceipt({
        hash: await registry.write.transferOwnership([other], { account: owner, gas: 100_000n }),
      });
      assert.equal(transferred.status, 'success');
      assert.equal(parseEventLogs({ abi: registry.abi, logs: transferred.logs, eventName: 'OwnershipTransferred' }).length, 0);
      const accepted = await publicClient.waitForTransactionReceipt({
        hash: await registry.write.acceptOwnership([], { account: other, gas: 100_000n }),
      });
      assert.equal(accepted.status, 'success');
      assert.equal((await registry.read.owner()).toLowerCase(), other.toLowerCase());

      await assert.rejects(setVerifierCall(owner, replacement.address), error => error.data === expectedUnauthorized);
      assert.equal((await registry.read.verifier()).toLowerCase(), verifier.address.toLowerCase());
      assert.equal((await verifierEvents()).length, 1);
    });

    await t.test('the new owner can update the verifier and emits one event', async () => {
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: await registry.write.setVerifier([replacement.address], { account: other, gas: 100_000n }),
      });
      assert.equal(receipt.status, 'success');
      const updates = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'VerifierUpdated' });
      assert.equal(updates.length, 1);
      assert.equal(updates[0].args.oldVerifier.toLowerCase(), verifier.address.toLowerCase());
      assert.equal(updates[0].args.newVerifier.toLowerCase(), replacement.address.toLowerCase());
      assert.equal((await registry.read.verifier()).toLowerCase(), replacement.address.toLowerCase());
      assert.equal((await verifierEvents()).length, 2);
    });
  } finally {
    await provider.disconnect();
  }
});
