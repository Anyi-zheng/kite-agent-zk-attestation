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

const revertingVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract RevertingVerifier is IKiteVerifier {
    error VerifierCalled();
    function verifyProof(bytes calldata, uint256[4] calldata) external pure override returns (bool) {
        revert VerifierCalled();
    }
}`;

test('unauthorized anchor submissions are rejected before stale-epoch checks and verifier calls', async t => {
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
      name: 'Private authorization precedence test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, operator, outsider] = await wallet.getAddresses();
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

    const mock = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const reverting = await deploy('RevertingVerifier.sol', 'RevertingVerifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [mock.address]);
    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);

    const anchor = (from, candidateAgentId, computationEpoch, candidateStateHash = stateHash) => provider.request({
      method: 'eth_call',
      params: [{
        from,
        to: registry.address,
        data: encodeFunctionData({
          abi: registry.abi,
          functionName: 'anchorAttestation',
          args: [candidateAgentId, candidateStateHash, computationEpoch, receiptHash, proof],
        }),
      }, 'latest'],
    });
    const revertData = async (from, candidateAgentId, computationEpoch, candidateStateHash = stateHash) => {
      try {
        await anchor(from, candidateAgentId, computationEpoch, candidateStateHash);
      } catch (error) {
        return typeof error?.data === 'string' ? error.data : '';
      }
      assert.fail('expected anchorAttestation to revert');
    };
    const send = async (promise) => {
      const hash = await promise;
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
    };

    await send(registry.write.anchorAttestation(
      [agentId, stateHash, 5n, receiptHash, proof], { account: owner, gas: 500_000n }));
    await send(registry.write.setAgentOperator([agentId, operator], { account: owner, gas: 100_000n }));
    await send(registry.write.setVerifier([reverting.address], { account: owner, gas: 200_000n }));

    await t.test('zero sentinels are rejected before the authorization check', async () => {
      const zero = '0x' + '00'.repeat(32);
      assert.equal(await revertData(outsider, zero, 6n), toFunctionSelector('EmptyAgentId()'));
      assert.equal(await revertData(outsider, agentId, 6n, zero), toFunctionSelector('EmptyStateHash()'));
      assert.equal(
        await revertData(operator, agentId, 6n),
        toFunctionSelector('VerifierCalled()'),
        'the registered operator passes authorization and reaches the verifier',
      );
    });

    await t.test('an unauthorized caller gets Unauthorized even for a stale epoch', async () => {
      const unauthorized = toFunctionSelector('Unauthorized()');
      for (const caller of [outsider, owner]) {
        const stale = await revertData(caller, agentId, 5n);
        assert.equal(stale, unauthorized);
        assert.notEqual(stale, toFunctionSelector('StaleComputationEpoch(uint256,uint256)'));
        assert.equal(await revertData(caller, agentId, 6n), unauthorized);
      }
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 5n);
    });
  } finally {
    await provider.disconnect();
  }
});
