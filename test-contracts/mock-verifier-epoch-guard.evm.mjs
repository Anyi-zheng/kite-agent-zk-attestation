import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, getContract } from 'viem';

test('mock verifier rejects a zero computation epoch public input on a private EVM', async t => {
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
    const { abi, evm } = output.contracts['MockGroth16Verifier.sol'].MockGroth16Verifier;
    const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, account: owner, gas: 3_000_000n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');
    const mock = getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });

    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);

    await t.test('accepts a non-zero epoch with non-zero identifiers', async () => {
      assert.equal(await mock.read.verifyProof([proof, [agentId, stateHash, 1n, receiptHash]]), true);
    });

    await t.test('rejects epoch zero even when all other public inputs and proof are valid', async () => {
      assert.equal(await mock.read.verifyProof([proof, [agentId, stateHash, 0n, receiptHash]]), false);
    });
  } finally {
    await provider.disconnect();
  }
});
