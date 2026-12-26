import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, encodeFunctionData, getContract, toFunctionSelector } from 'viem';

// Configurable verifier: can fail by reverting, or remove its own code.
// Nothing here is a production proof system; it only isolates registry behaviour.
const fragileVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract FragileVerifier is IKiteVerifier {
    bool public shouldRevert;

    function setShouldRevert(bool value) external {
        shouldRevert = value;
    }

    function destroy() external {
        selfdestruct(payable(msg.sender));
    }

    function verifyProof(bytes calldata, uint256[4] calldata) external view override returns (bool) {
        if (shouldRevert) revert("verifier offline");
        return true;
    }
}`;

test('anchoring rechecks verifier availability and leaves state unchanged on failure', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': { content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8') },
    'FragileVerifier.sol': { content: fragileVerifier },
  };
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);
  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private contract test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = output.contracts[file][name];
      const hash = await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };
    const verifier = await deploy('FragileVerifier.sol', 'FragileVerifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);
    const agentA = '0x' + 'aa'.repeat(32);
    const agentB = '0x' + 'bb'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const anchoredCount = async () => (await publicClient.getContractEvents({
      address: registry.address, abi: registry.abi, eventName: 'AttestationAnchored', fromBlock: 0n,
    })).length;

    await t.test('a verifier revert bubbles out without advancing the epoch', async () => {
      await publicClient.waitForTransactionReceipt({ hash: await verifier.write.setShouldRevert([true], { account: owner }) });
      await assert.rejects(registry.simulate.anchorAttestation([agentB, stateHash, 1n, receiptHash, proof], { account: owner }));
      assert.equal(await registry.read.agentLatestEpoch([agentB]), 0n);
      assert.equal(await anchoredCount(), 0);
      await publicClient.waitForTransactionReceipt({ hash: await verifier.write.setShouldRevert([false], { account: owner }) });
    });

    await t.test('the verifier accepts a proof while its code is present', async () => {
      const hash = await registry.write.anchorAttestation([agentA, stateHash, 1n, receiptHash, proof], { account: owner, gas: 500_000n });
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 1n);
      assert.equal(await anchoredCount(), 1);
    });

    await t.test('losing the verifier code makes anchoring revert with InvalidVerifier', async () => {
      await publicClient.waitForTransactionReceipt({ hash: await verifier.write.destroy({ account: owner }) });
      const remainingCode = await publicClient.getCode({ address: verifier.address });
      assert.ok(remainingCode === undefined || remainingCode === '0x', `verifier code remains: ${remainingCode}`);
      // Compare the revert selector, so a generic call failure cannot satisfy this test.
      await assert.rejects(
        provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
          data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation', args: [agentA, stateHash, 2n, receiptHash, proof] }) }, 'latest'] }),
        error => typeof error?.data === 'string'
          && error.data.slice(0, 10) === toFunctionSelector('InvalidVerifier(address)'));
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 1n);
      assert.equal(await anchoredCount(), 1);
      await assert.rejects(registry.simulate.setVerifier([verifier.address], { account: owner }));
    });

    await t.test('local sentinel and epoch checks precede the verifier code check', async () => {
      const zero = '0x' + '00'.repeat(32);
      const callSelector = async (agentId, candidateStateHash, epoch) => {
        try {
          await provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
            data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation', args: [agentId, candidateStateHash, epoch, receiptHash, proof] }) }, 'latest'] });
        } catch (error) {
          return typeof error?.data === 'string' ? error.data.slice(0, 10) : undefined;
        }
        assert.fail('expected anchorAttestation to revert');
      };

      assert.equal(await callSelector(zero, stateHash, 2n), toFunctionSelector('EmptyAgentId()'));
      assert.equal(await callSelector(agentA, zero, 2n), toFunctionSelector('EmptyStateHash()'));
      assert.equal(await callSelector(agentA, stateHash, 1n), toFunctionSelector('StaleComputationEpoch(uint256,uint256)'));
      // With a valid epoch, the missing verifier code is what rejects the call.
      assert.equal(await callSelector(agentA, stateHash, 2n), toFunctionSelector('InvalidVerifier(address)'));
      assert.equal(await registry.read.agentLatestEpoch([agentA]), 1n);
      assert.equal(await anchoredCount(), 1);
    });
  } finally {
    await provider.disconnect();
  }
});
