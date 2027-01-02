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
} from 'viem';

// The registry's IKiteVerifier.verifyProof is declared `view`, so the call is
// performed with STATICCALL. This test-only verifier has the same selector but
// attempts a state write, which must be rejected by the static call context.
const stateMutatingVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
contract StateMutatingVerifier {
    uint256 public calls;
    function verifyProof(bytes calldata, uint256[4] calldata) external returns (bool) {
        calls += 1;
        return true;
    }
}`;

test('anchorAttestation calls the verifier in a read-only static context', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': {
      content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8'),
    },
    'MockGroth16Verifier.sol': {
      content: await fs.readFile(new URL('../contracts/MockGroth16Verifier.sol', import.meta.url), 'utf8'),
    },
    'StateMutatingVerifier.sol': { content: stateMutatingVerifier },
  };
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  assert.deepEqual((output.errors ?? []).filter(error => error.severity === 'error'), []);

  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 1337, hardfork: 'shanghai' },
    wallet: { deterministic: true },
  });
  try {
    const chain = defineChain({
      id: 1337,
      name: 'Private static verifier call test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const artifact = (file, name) => ({
      abi: output.contracts[file][name].abi,
      bytecode: '0x' + output.contracts[file][name].evm.bytecode.object,
    });
    const deploy = async (file, name, args = []) => {
      const code = artifact(file, name);
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy('StateMutatingVerifier.sol', 'StateMutatingVerifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);

    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const digest = await registry.read.computeAttestationDigest([agentId, stateHash, 1n, receiptHash]);

    await t.test('state writes from the verifier revert the anchor call', async () => {
      assert.equal(await verifier.read.calls(), 0n);
      await assert.rejects(
        publicClient.call({
          account: owner,
          to: registry.address,
          data: encodeFunctionData({
            abi: registry.abi,
            functionName: 'anchorAttestation',
            args: [agentId, stateHash, 1n, receiptHash, proof],
          }),
        }),
        /revert|invalid|static/i,
      );
      assert.equal(await verifier.read.calls(), 0n);
    });

    await t.test('failed static verification leaves registry state unchanged', async () => {
      const record = await registry.read.attestations([digest]);
      assert.equal(record[3], 0n);
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n);
    });
  } finally {
    await provider.disconnect();
  }
});
