import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, encodeFunctionData, getContract, parseEventLogs, toFunctionSelector, zeroAddress } from 'viem';

test('cancelling an ownership nomination clears the candidate and emits no transfer', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const compiled = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((compiled.errors ?? []).filter(error => error.severity === 'error'), []);
  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private ownership cancel test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, candidate, replacement] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = compiled.contracts[file][name];
      const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };
    const verifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const replacementVerifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);
    const send = async (functionName, args, account) => {
      const hash = await wallet.writeContract({ address: registry.address, abi: registry.abi, functionName, args, account, gas: 500_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return receipt;
    };
    const unauthorized = (functionName, args, account) => assert.rejects(
      provider.request({ method: 'eth_call', params: [{ from: account, to: registry.address,
        data: encodeFunctionData({ abi: registry.abi, functionName, args }) }, 'latest'] }),
      error => error.data === toFunctionSelector('Unauthorized()'));
    const addressEqual = (actual, expected) => assert.equal(actual.toLowerCase(), expected.toLowerCase());

    await t.test('a pending candidate is registered before cancellation', async () => {
      const receipt = await send('transferOwnership', [candidate], owner);
      const [started] = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'OwnershipTransferStarted' });
      assert.equal(started.args.previousOwner.toLowerCase(), owner.toLowerCase());
      addressEqual(started.args.newOwner, candidate);
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), candidate);
    });

    await t.test('only the owner can cancel a pending nomination', async () => {
      await unauthorized('transferOwnership', [zeroAddress], candidate);
      await unauthorized('transferOwnership', [zeroAddress], replacement);
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), candidate);
    });

    await t.test('transferring to address zero clears the candidate and emits only the cancellation event', async () => {
      const receipt = await send('transferOwnership', [zeroAddress], owner);
      const started = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'OwnershipTransferStarted' });
      assert.equal(started.length, 1);
      assert.equal(started[0].args.previousOwner.toLowerCase(), owner.toLowerCase());
      assert.equal(started[0].args.newOwner, zeroAddress);
      assert.equal(parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'OwnershipTransferred' }).length, 0);
      addressEqual(await registry.read.owner(), owner);
      assert.equal(await registry.read.pendingOwner(), zeroAddress);
    });

    await t.test('the cancelled candidate cannot accept or administer, while the owner keeps authority', async () => {
      await unauthorized('acceptOwnership', [], candidate);
      await unauthorized('setVerifier', [replacementVerifier.address], candidate);
      await unauthorized('transferOwnership', [candidate], candidate);

      await send('setVerifier', [replacementVerifier.address], owner);
      addressEqual(await registry.read.verifier(), replacementVerifier.address);
      const receipt = await send('transferOwnership', [replacement], owner);
      addressEqual(await registry.read.pendingOwner(), replacement);
      const accepted = await send('acceptOwnership', [], replacement);
      const [transferred] = parseEventLogs({ abi: registry.abi, logs: accepted.logs, eventName: 'OwnershipTransferred' });
      addressEqual(transferred.args.previousOwner, owner);
      addressEqual(transferred.args.newOwner, replacement);
      assert.equal(await registry.read.pendingOwner(), zeroAddress);
      assert.ok(receipt);
    });
  } finally {
    await provider.disconnect();
  }
});
