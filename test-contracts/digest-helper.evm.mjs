import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, encodePacked, getContract, keccak256 } from 'viem';

test('contract exposes the correctly named attestation digest helper', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private digest test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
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
    const expected = keccak256(encodePacked(
      ['bytes32', 'bytes32', 'uint256', 'bytes32'],
      [agentId, stateHash, 1n, receiptHash]
    ));

    await t.test('computeAttestationDigest matches the packed off-chain encoding', async () => {
      assert.equal(
        (await registry.read.computeAttestationDigest([agentId, stateHash, 1n, receiptHash])).toLowerCase(),
        expected
      );
    });

    await t.test('legacy keppetAttestationDigest remains a compatible alias', async () => {
      assert.equal(
        (await registry.read.keppetAttestationDigest([agentId, stateHash, 1n, receiptHash])).toLowerCase(),
        expected
      );
    });

    await t.test('anchorAttestation returns the same digest as the named helper', async () => {
      const hash = await registry.write.anchorAttestation(
        [agentId, stateHash, 1n, receiptHash, proof], { account: owner, gas: 500_000n });
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      const simulation = await registry.simulate.anchorAttestation(
        [agentId, '0x' + '55'.repeat(32), 2n, receiptHash, proof], { account: owner });
      assert.equal(
        simulation.result.toLowerCase(),
        keccak256(encodePacked(
          ['bytes32', 'bytes32', 'uint256', 'bytes32'],
          [agentId, '0x' + '55'.repeat(32), 2n, receiptHash]
        ))
      );
    });
  } finally {
    await provider.disconnect();
  }
});
