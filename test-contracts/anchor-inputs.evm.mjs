import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, decodeAbiParameters, defineChain, encodeFunctionData, encodePacked, getContract, keccak256, toFunctionSelector, zeroHash } from 'viem';

// Accepts every proof, so only the registry's own checks can reject a submission.
const permissiveVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract PermissiveVerifier is IKiteVerifier {
    function verifyProof(bytes calldata, uint256[4] calldata) external pure override returns (bool) {
        return true;
    }
}`;

test('anchoring rejects zero sentinel identifiers on a private, in-process EVM', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': { content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8') },
    'PermissiveVerifier.sol': { content: permissiveVerifier },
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
    const verifier = await deploy('PermissiveVerifier.sol', 'PermissiveVerifier');
    const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [verifier.address]);
    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    // Compare the raw revert data so an unrelated revert cannot satisfy the test.
    const assertAnchorReverts = (args, errorSignature) => assert.rejects(
      provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
        data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation', args }) }, 'latest'] }),
      error => error.data === toFunctionSelector(errorSignature));

    await t.test('a zero agent ID is rejected', async () => {
      await assertAnchorReverts([zeroHash, stateHash, 1n, receiptHash, '0x'], 'EmptyAgentId()');
    });
    await t.test('a zero state hash (empty state tree root) is rejected', async () => {
      await assertAnchorReverts([agentId, zeroHash, 1n, receiptHash, '0x'], 'EmptyStateHash()');
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n);
    });
    await t.test('a zero epoch is rejected for a fresh agent', async () => {
      const freshAgent = '0x' + '44'.repeat(32);
      await assert.rejects(
        provider.request({ method: 'eth_call', params: [{ from: owner, to: registry.address,
          data: encodeFunctionData({ abi: registry.abi, functionName: 'anchorAttestation',
            args: [freshAgent, stateHash, 0n, receiptHash, '0x'] }) }, 'latest'] }),
        error => {
          const selector = toFunctionSelector('StaleComputationEpoch(uint256,uint256)');
          if (!error.data?.startsWith(selector)) return false;
          const [provided, current] = decodeAbiParameters(
            [{ type: 'uint256' }, { type: 'uint256' }],
            '0x' + error.data.slice(selector.length)
          );
          return provided === 0n && current === 0n;
        }
      );
      assert.equal(await registry.read.agentLatestEpoch([freshAgent]), 0n);
      const digest = await registry.read.keppetAttestationDigest([freshAgent, stateHash, 0n, receiptHash]);
      const record = await registry.read.attestations([digest]);
      assert.equal(record.timestamp ?? record[3], 0n);
    });
    await t.test('non-zero identifiers still anchor', async () => {
      const hash = await registry.write.anchorAttestation(
        [agentId, stateHash, 1n, receiptHash, '0x'], { account: owner, gas: 500_000n });
      assert.equal((await publicClient.waitForTransactionReceipt({ hash })).status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);
    });

    await t.test('the digest helper matches the packed off-chain encoding', async () => {
      const digest = keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [agentId, stateHash, 1n, receiptHash]
      ));
      assert.equal(
        (await registry.read.keppetAttestationDigest([agentId, stateHash, 1n, receiptHash])).toLowerCase(),
        digest
      );

      // The simulation returns the same digest the real transaction emitted.
      const nextStateHash = '0x' + '55'.repeat(32);
      const nextDigest = keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [agentId, nextStateHash, 2n, receiptHash]
      ));
      assert.equal(
        (await registry.simulate.anchorAttestation(
          [agentId, nextStateHash, 2n, receiptHash, '0x'], { account: owner }
        )).result.toLowerCase(),
        nextDigest
      );
    });

    await t.test('anchoring emits and stores the same digest and record fields', async () => {
      const digest = keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [agentId, stateHash, 1n, receiptHash]
      ));
      const events = await publicClient.getContractEvents({
        address: registry.address, abi: registry.abi,
        eventName: 'AttestationAnchored', args: { agentId }, fromBlock: 0n,
      });
      assert.equal(events.length, 1);
      const { args } = events[0];
      assert.equal(args.attestationHash.toLowerCase(), digest);
      assert.equal(args.stateHash.toLowerCase(), stateHash);
      assert.equal(args.computationEpoch, 1n);
      assert.equal(args.attestor.toLowerCase(), owner.toLowerCase());
      assert.equal(args.x402ReceiptHash.toLowerCase(), receiptHash);

      const raw = await registry.read.attestations([digest]);
      const record = Array.isArray(raw)
        ? { agentId: raw[0], stateHash: raw[1], computationEpoch: raw[2], timestamp: raw[3], attestor: raw[4], x402ReceiptHash: raw[5] }
        : raw;
      assert.equal(record.agentId.toLowerCase(), agentId);
      assert.equal(record.stateHash.toLowerCase(), stateHash);
      assert.equal(record.computationEpoch, 1n);
      assert.ok(record.timestamp > 0n);
      assert.equal(record.attestor.toLowerCase(), owner.toLowerCase());
      assert.equal(record.x402ReceiptHash.toLowerCase(), receiptHash);
    });
  } finally {
    await provider.disconnect();
  }
});
