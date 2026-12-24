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

// Test-only verifier that fails loudly if validation reaches it when it should not.
const revertingVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract RevertingVerifier is IKiteVerifier {
    error VerifierCalled();
    function verifyProof(bytes calldata, uint256[4] calldata) external pure override returns (bool) {
        revert VerifierCalled();
    }
}`;

test('local anchor validation rejects before invoking the verifier', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': {
      content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8'),
    },
    'MockGroth16Verifier.sol': {
      content: await fs.readFile(new URL('../contracts/MockGroth16Verifier.sol', import.meta.url), 'utf8'),
    },
    'RevertingVerifier.sol': { content: revertingVerifier },
  };
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 1337, hardfork: 'shanghai' },
    wallet: { deterministic: true },
  });
  try {
    const chain = defineChain({
      id: 1337,
      name: 'Private local validation test',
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

    const reverting = await deploy('RevertingVerifier.sol', 'RevertingVerifier');
    const guarded = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [reverting.address]);
    const mock = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const anchored = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [mock.address]);

    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);

    const callAnchor = (registry, args) => provider.request({
      method: 'eth_call',
      params: [{
        from: owner,
        to: registry.address,
        data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation', args }),
      }, 'latest'],
    });
    const revertData = async (registry, args) => {
      try {
        await callAnchor(registry, args);
      } catch (error) {
        return typeof error?.data === 'string' ? error.data : '';
      }
      assert.fail('expected anchorAttestation to revert');
    };

    await t.test('control: a valid anchor does reach the reverting verifier', async () => {
      assert.equal(
        await revertData(guarded, [agentId, stateHash, 1n, receiptHash, proof]),
        toFunctionSelector('VerifierCalled()'),
      );
    });

    await t.test('zero sentinel identifiers are rejected without calling the verifier', async () => {
      const zero = '0x' + '00'.repeat(32);
      assert.equal(
        await revertData(guarded, [zero, stateHash, 1n, receiptHash, proof]),
        toFunctionSelector('EmptyAgentId()'),
      );
      assert.equal(
        await revertData(guarded, [agentId, zero, 1n, receiptHash, proof]),
        toFunctionSelector('EmptyStateHash()'),
      );
    });

    await t.test('replayed and rolled-back epochs are rejected without calling the verifier', async () => {
      const anchoredHash = await anchored.write.anchorAttestation(
        [agentId, stateHash, 5n, receiptHash, proof],
        { account: owner, gas: 500_000n },
      );
      assert.equal((await publicClient.waitForTransactionReceipt({ hash: anchoredHash })).status, 'success');
      const updateHash = await anchored.write.setVerifier([reverting.address], { account: owner, gas: 200_000n });
      assert.equal((await publicClient.waitForTransactionReceipt({ hash: updateHash })).status, 'success');

      const staleSelector = toFunctionSelector('StaleComputationEpoch(uint256,uint256)');
      for (const epoch of [5n, 4n]) {
        const data = await revertData(anchored, [agentId, stateHash, epoch, receiptHash, proof]);
        assert.ok(data.startsWith(staleSelector), `expected StaleComputationEpoch revert, received ${data}`);
        assert.notEqual(data, toFunctionSelector('VerifierCalled()'));
      }

      assert.equal(
        await revertData(anchored, [agentId, stateHash, 6n, receiptHash, proof]),
        toFunctionSelector('VerifierCalled()'),
      );
    });
  } finally {
    await provider.disconnect();
  }
});
