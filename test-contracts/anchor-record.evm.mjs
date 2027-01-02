import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, getContract, parseEventLogs } from 'viem';

// Accepts every proof so the assertions below cover the registry's record keeping,
// not any particular verifier implementation.
const permissiveVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
import "./KiteAgentZKAttestation.sol";
contract PermissiveVerifier is IKiteVerifier {
    function verifyProof(bytes calldata, uint256[4] calldata) external pure override returns (bool) {
        return true;
    }
}`;

test('anchored attestations persist the submitted record and emit matching events', async t => {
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
    const [owner, other] = await wallet.getAddresses();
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
    const proof = '0x' + '44'.repeat(48);
    const epoch = 7n;

    const grantHash = await registry.write.setAgentOperator([agentId, other], { account: owner, gas: 100_000n });
    assert.equal((await publicClient.waitForTransactionReceipt({ hash: grantHash })).status, 'success');

    const hash = await registry.write.anchorAttestation(
      [agentId, stateHash, epoch, receiptHash, proof], { account: other, gas: 500_000n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');

    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    const events = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'AttestationAnchored' });
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.args.agentId?.toLowerCase(), agentId);
    assert.equal(event.args.stateHash?.toLowerCase(), stateHash);
    assert.equal(event.args.computationEpoch, epoch);
    assert.equal(event.args.x402ReceiptHash?.toLowerCase(), receiptHash);
    assert.equal(event.args.attestor?.toLowerCase(), other.toLowerCase());
    assert.match(event.args.attestationHash ?? '', /^0x[0-9a-f]{64}$/);

    const digest = event.args.attestationHash;
    assert.equal(await registry.read.agentLatestEpoch([agentId]), epoch);

    const record = await registry.read.attestations([digest]);
    assert.equal(record[0].toLowerCase(), agentId);
    assert.equal(record[1].toLowerCase(), stateHash);
    assert.equal(record[2], epoch);
    assert.equal(record[3], block.timestamp);
    assert.equal(record[4].toLowerCase(), other.toLowerCase());
    assert.equal(record[5].toLowerCase(), receiptHash);

    await t.test('a later epoch for the same agent adds a new record without changing the first', async () => {
      const nextEpoch = 8n;
      const nextHash = await registry.write.anchorAttestation(
        [agentId, stateHash, nextEpoch, receiptHash, proof], { account: other, gas: 500_000n });
      const nextReceipt = await publicClient.waitForTransactionReceipt({ hash: nextHash });
      assert.equal(nextReceipt.status, 'success');
      assert.equal(await registry.read.agentLatestEpoch([agentId]), nextEpoch);

      const first = await registry.read.attestations([digest]);
      assert.equal(first[2], epoch);
      assert.equal(first[4].toLowerCase(), other.toLowerCase());

      const [nextEvent] = parseEventLogs({ abi: registry.abi, logs: nextReceipt.logs, eventName: 'AttestationAnchored' });
      assert.notEqual(nextEvent.args.attestationHash, digest);
      assert.equal(nextEvent.args.attestationHash, await registry.read.keppetAttestationDigest([agentId, stateHash, nextEpoch, receiptHash]));
    });
  } finally {
    await provider.disconnect();
  }
});
