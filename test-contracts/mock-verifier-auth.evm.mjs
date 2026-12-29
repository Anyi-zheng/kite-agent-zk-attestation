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

const PROOF = '0x' + '44'.repeat(32);
const PUBLIC_INPUTS = [1n, 2n, 3n, 4n];

test('mock verifier acceptance can only be toggled by its deployer', async t => {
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
    const [owner, other] = await wallet.getAddresses();
    const { abi, evm } = output.contracts['MockGroth16Verifier.sol'].MockGroth16Verifier;
    const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, account: owner, gas: 1_000_000n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');
    const mock = getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    const expectedUnauthorized = toFunctionSelector('Unauthorized()');

    const callToggle = (from, value) => provider.request({
      method: 'eth_call',
      params: [{
        from,
        to: mock.address,
        data: encodeFunctionData({ abi, functionName: 'setShouldPass', args: [value] }),
      }, 'latest'],
    });

    const toggle = async value => {
      const txHash = await mock.write.setShouldPass([value], { account: owner, gas: 100_000n });
      return publicClient.waitForTransactionReceipt({ hash: txHash });
    };

    await t.test('records the deployer and rejects other accounts', async () => {
      assert.equal((await mock.read.owner()).toLowerCase(), owner.toLowerCase());
      await assert.rejects(callToggle(other, false), error => error.data === expectedUnauthorized);
      assert.equal(await mock.read.shouldPass(), true);

      assert.equal((await toggle(false)).status, 'success');
      assert.equal(await mock.read.shouldPass(), false);
      await assert.rejects(callToggle(other, true), error => error.data === expectedUnauthorized);
      assert.equal(await mock.read.shouldPass(), false);
    });

    await t.test('the owner toggle controls proof acceptance and emits an event', async () => {
      assert.equal(await mock.read.verifyProof([PROOF, PUBLIC_INPUTS]), false);
      assert.equal((await toggle(true)).status, 'success');
      assert.equal(await mock.read.verifyProof([PROOF, PUBLIC_INPUTS]), true);

      const events = await publicClient.getContractEvents({
        address: mock.address, abi, eventName: 'ShouldPassUpdated', fromBlock: 0n,
      });
      // The constructor logs the initial true state before both owner toggles.
      assert.deepEqual(events.map(e => e.args.shouldPass), [true, false, true]);
    });

    await t.test('short proofs and zero identifiers are still rejected', async () => {
      assert.equal(await mock.read.verifyProof(['0x1234', PUBLIC_INPUTS]), false);
      assert.equal(await mock.read.verifyProof([PROOF, [0n, 2n, 3n, 4n]]), false);
      assert.equal(await mock.read.verifyProof([PROOF, [1n, 0n, 3n, 4n]]), false);
    });
  } finally {
    await provider.disconnect();
  }
});
