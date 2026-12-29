import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, encodeFunctionData, getContract, parseEventLogs, toFunctionSelector, zeroAddress } from 'viem';

test('replaced ownership candidates lose authority on a private, in-process EVM', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const compiled = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((compiled.errors ?? []).filter(error => error.severity === 'error'), []);
  // 隔离EVM使用合成账户和测试余额；不接触Kite RPC、真实钱包或外部资金。
  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private ownership test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, first, replacement, next] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = compiled.contracts[file][name];
      const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };
    const verifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const secondVerifier = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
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
    const event = (receipt, eventName) => {
      const logs = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName });
      assert.equal(logs.length, 1);
      return logs[0].args;
    };

    await t.test('the initial nomination preserves the owner and announces its candidate', async () => {
      const receipt = await send('transferOwnership', [first], owner);
      const args = event(receipt, 'OwnershipTransferStarted');
      addressEqual(args.previousOwner, owner);
      addressEqual(args.newOwner, first);
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), first);
    });
    await t.test('a second nomination replaces the pending candidate without transferring ownership', async () => {
      const receipt = await send('transferOwnership', [replacement], owner);
      const args = event(receipt, 'OwnershipTransferStarted');
      addressEqual(args.previousOwner, owner);
      addressEqual(args.newOwner, replacement);
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), replacement);
      assert.equal(parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'OwnershipTransferred' }).length, 0);
    });
    await t.test('a superseded candidate cannot cancel the replacement nomination', async () => {
      await unauthorized('transferOwnership', [zeroAddress], first);
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), replacement);
    });
    await t.test('the superseded candidate cannot accept or administer the registry', async () => {
      // 精确匹配Unauthorized，避免无关revert或未等待的交易掩盖权限回归。
      await unauthorized('acceptOwnership', [], first);
      for (const account of [first, replacement, next]) {
        await unauthorized('setVerifier', [secondVerifier.address], account);
        await unauthorized('transferOwnership', [next], account);
      }
      addressEqual(await registry.read.owner(), owner);
      addressEqual(await registry.read.pendingOwner(), replacement);
      addressEqual(await registry.read.verifier(), verifier.address);
      await send('setVerifier', [secondVerifier.address], owner);
      addressEqual(await registry.read.verifier(), secondVerifier.address);
    });
    await t.test('only the latest candidate accepts and the previous owner loses administrative authority', async () => {
      const receipt = await send('acceptOwnership', [], replacement);
      const args = event(receipt, 'OwnershipTransferred');
      addressEqual(args.previousOwner, owner);
      addressEqual(args.newOwner, replacement);
      addressEqual(await registry.read.owner(), replacement);
      assert.equal(await registry.read.pendingOwner(), zeroAddress);
      for (const account of [owner, first]) {
        await unauthorized('acceptOwnership', [], account);
        await unauthorized('setVerifier', [verifier.address], account);
        await unauthorized('transferOwnership', [next], account);
      }
      await send('setVerifier', [verifier.address], replacement);
      addressEqual(await registry.read.verifier(), verifier.address);
    });
    await t.test('a later owner can supersede another nomination without reviving an old candidate', async () => {
      await send('transferOwnership', [first], replacement);
      await send('transferOwnership', [next], replacement);
      await unauthorized('acceptOwnership', [], first);
      const receipt = await send('acceptOwnership', [], next);
      const args = event(receipt, 'OwnershipTransferred');
      addressEqual(args.previousOwner, replacement);
      addressEqual(args.newOwner, next);
      addressEqual(await registry.read.owner(), next);
      assert.equal(await registry.read.pendingOwner(), zeroAddress);
      await unauthorized('setVerifier', [secondVerifier.address], replacement);
    });
  } finally {
    await provider.disconnect();
  }
});
