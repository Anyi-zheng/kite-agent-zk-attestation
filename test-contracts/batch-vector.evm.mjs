import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ganache from 'ganache';
import solc from 'solc';
import { encodeDeployData, decodeAbiParameters, parseAbiParameters } from 'viem';

// Run a constructor in eth_call so the Solidity encoder can be checked without a deployment.
const source = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
contract BatchVector {
    struct Item { bytes32 agentId; bytes32 stateHash; uint256 epoch; bytes32 receipt; bytes proof; }
    constructor(Item[] memory items) {
        bytes32[] memory hashes = new bytes32[](items.length);
        for (uint256 i = 0; i < items.length; i++) {
            Item memory p = items[i];
            hashes[i] = keccak256(abi.encode(keccak256("kite-proof-item-v1"),
                p.agentId, p.stateHash, p.epoch, p.receipt, p.proof));
        }
        bytes32 batch = keccak256(abi.encode(keccak256("kite-proof-batch-v1"), hashes.length, hashes));
        bytes memory result = abi.encode(hashes, batch);
        assembly { return(add(result, 32), mload(result)) }
    }
}`;

test('Solidity ABI encoding reproduces the published batch vector', async () => {
  const fixture = JSON.parse(await readFile(new URL('../docs/batch-commitment-v1.json', import.meta.url), 'utf8'));
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity', sources: { 'Vector.sol': { content: source } },
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
  })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);
  const { abi, evm } = output.contracts['Vector.sol'].BatchVector;
  const items = fixture.proofs.map(p => ({
    agentId: p.agentId, stateHash: p.stateHash, epoch: BigInt(p.computationEpoch),
    receipt: p.x402ReceiptHash, proof: p.zkProof
  }));
  const data = encodeDeployData({ abi, bytecode: '0x' + evm.bytecode.object, args: [items] });
  const provider = ganache.provider({ logging: { quiet: true }, chain: { hardfork: 'shanghai' } });
  try {
    const raw = await provider.request({ method: 'eth_call', params: [{ data }, 'latest'] });
    const [digests, batch] = decodeAbiParameters(parseAbiParameters('bytes32[], bytes32'), raw);
    assert.deepEqual(digests, fixture.proofDigests);
    assert.equal(batch, fixture.commitment);
  } finally {
    await provider.disconnect();
  }
});
