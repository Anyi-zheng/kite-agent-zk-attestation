import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, getContract } from 'viem';

// Test-only verifier that accepts only the exact proof bytes and public inputs
// configured by the test. It is not a production proof system.
const exactInputsVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract ExactInputsVerifier is IKiteVerifier {
    bytes32 public expectedProofHash;
    uint256[4] public expectedInputs;

    function setExpected(bytes calldata proof, uint256[4] calldata inputs) external {
        expectedProofHash = keccak256(proof);
        for (uint256 i = 0; i < 4; i++) {
            expectedInputs[i] = inputs[i];
        }
    }

    function verifyProof(
        bytes calldata proof,
        uint256[4] calldata publicInputs
    ) external view override returns (bool) {
        if (keccak256(proof) != expectedProofHash) return false;
        for (uint256 i = 0; i < 4; i++) {
            if (publicInputs[i] != expectedInputs[i]) return false;
        }
        return true;
    }
}`;

test('anchorAttestation forwards the exact proof and four public inputs to the verifier', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': {
      content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8'),
    },
    'ExactInputsVerifier.sol': { content: exactInputsVerifier },
  };
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  assert.deepEqual((output.errors ?? []).filter((e) => e.severity === 'error'), []);

  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 1337, hardfork: 'shanghai' },
    wallet: { deterministic: true },
  });
  try {
    const chain = defineChain({
      id: 1337,
      name: 'Private verifier inputs test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = output.contracts[file][name];
      const hash = await wallet.deployContract({
        abi, bytecode: '0x' + evm.bytecode.object, args, account: owner, gas: 3_000_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy('ExactInputsVerifier.sol', 'ExactInputsVerifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);

    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const argsAtEpoch = (epoch, overrides = {}) => [
      overrides.agentId ?? agentId,
      overrides.stateHash ?? stateHash,
      epoch,
      overrides.receiptHash ?? receiptHash,
      overrides.proof ?? proof,
    ];
    const expectedInputs = (epoch) => [
      BigInt(agentId), BigInt(stateHash), epoch, BigInt(receiptHash),
    ];

    const configureReceipt = await publicClient.waitForTransactionReceipt({
      hash: await verifier.write.setExpected([proof, expectedInputs(2n)], { account: owner, gas: 500_000n }),
    });
    assert.equal(configureReceipt.status, 'success');

    await t.test('each mismatched field is rejected by the verifier and leaves state unchanged', async () => {
      const mismatches = [
        ['proof bytes', argsAtEpoch(2n, { proof: '0x' + '45'.repeat(32) })],
        ['agentId', argsAtEpoch(2n, { agentId: '0x' + '55'.repeat(32) })],
        ['stateHash', argsAtEpoch(2n, { stateHash: '0x' + '66'.repeat(32) })],
        ['computationEpoch', argsAtEpoch(3n)],
        ['x402ReceiptHash', argsAtEpoch(2n, { receiptHash: '0x' + '77'.repeat(32) })],
      ];
      for (const [label, args] of mismatches) {
        await assert.rejects(
          registry.simulate.anchorAttestation(args, { account: owner }),
          undefined,
          `${label} mismatch should be rejected`
        );
        assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n, `${label} must not advance epoch`);
      }
    });

    await t.test('matching proof bytes and public inputs are accepted and anchored', async () => {
      const hash = await registry.write.anchorAttestation(argsAtEpoch(2n), { account: owner, gas: 500_000n });
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 2n);
    });
  } finally {
    await provider.disconnect();
  }
});
