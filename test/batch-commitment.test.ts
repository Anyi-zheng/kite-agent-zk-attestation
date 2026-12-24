import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { encodeAbiParameters, keccak256, stringToHex } from 'viem';
import { computeBatchCommitment, computeProofItemDigest } from '../src/index.js';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';
const proof = (tail = '01'): AgentExecutionProof => ({ agentId: '0x' + '11'.repeat(32) as `0x${string}`, stateHash: '0x' + '22'.repeat(32) as `0x${string}`, computationEpoch: 1n, x402ReceiptHash: '0x' + '33'.repeat(32) as `0x${string}`, zkProof: '0x' + 'aa'.repeat(32) + tail as `0x${string}` });
const optimizer = new SnarkRecursionOptimizer();
describe('ordered proof batch commitments', () => {
  it('commits bytes beyond the first 32 and all public inputs', () => {
    const p = proof(), base = optimizer.commitProofs([p]).commitment;
    for (const changed of [proof('02'), { ...p, computationEpoch: 2n }, { ...p, agentId: p.stateHash }, { ...p, stateHash: p.agentId }, { ...p, x402ReceiptHash: p.agentId }]) {
      expect(optimizer.commitProofs([changed]).commitment).not.toBe(base);
    }
  });
  it('preserves order, multiplicity and duplicate contents', () => {
    const a = proof('01'), b = proof('02');
    expect(optimizer.commitProofs([a, b]).commitment).not.toBe(optimizer.commitProofs([b, a]).commitment);
    expect(optimizer.commitProofs([a, a]).commitment).not.toBe(optimizer.commitProofs([b, b]).commitment);
    expect(optimizer.commitProofs([a]).commitment).not.toBe(optimizer.commitProofs([a, a]).commitment);
  });
  it('matches an independently encoded versioned commitment vector', () => {
    const p = proof();
    const digest = keccak256(encodeAbiParameters([{type:'bytes32'}, {type:'bytes32'}, {type:'bytes32'}, {type:'uint256'}, {type:'bytes32'}, {type:'bytes'}], [keccak256(stringToHex('kite-proof-item-v1')), p.agentId, p.stateHash, p.computationEpoch, p.x402ReceiptHash, p.zkProof]));
    expect(computeProofItemDigest(p)).toBe(digest);
    const expected = keccak256(encodeAbiParameters([{type:'bytes32'}, {type:'uint256'}, {type:'bytes32[]'}], [keccak256(stringToHex('kite-proof-batch-v1')), 1n, [digest]]));
    expect(computeBatchCommitment([digest])).toBe(expected);
    expect(optimizer.commitProofs([p])).toEqual({commitment: expected, proofDigests: [digest]});
    expect(optimizer.foldProofs([p])).toMatchObject({nodeId: expected, aggregatedProof: expected, depth: 0});
  });
  it('matches the published cross-language batch vector', () => {
    const fixture = JSON.parse(readFileSync(new URL('../docs/batch-commitment-v1.json', import.meta.url), 'utf8'));
    const proofs = fixture.proofs.map((item: Omit<AgentExecutionProof, 'computationEpoch'> & { computationEpoch: string }) => ({
      ...item, computationEpoch: BigInt(item.computationEpoch),
    }));
    const expected = { proofDigests: fixture.proofDigests, commitment: fixture.commitment };
    expect(optimizer.commitProofs(proofs)).toEqual(expected);
    // Different ingestion times for the two occurrences of the same proof
    // must still produce the same portable item digest.
    const observed = proofs.map((p: AgentExecutionProof, index: number) => ({
      ...p, timestamp: 1700000000000 + index,
    }));
    expect(optimizer.commitProofs(observed)).toEqual(expected);
  });
  it('replays ordered digest lists and rejects incomplete lists', () => {
    const proofs = [proof('02'), proof('01'), proof('01')];
    const {proofDigests, commitment} = optimizer.commitProofs(proofs);
    expect(computeBatchCommitment(proofDigests)).toBe(commitment);
    expect(computeBatchCommitment(proofDigests.slice().reverse())).not.toBe(commitment);
    expect(() => computeBatchCommitment([])).toThrow();
    expect(() => computeBatchCommitment(['0x12'])).toThrow();
    expect(() => computeBatchCommitment(new Array(2))).toThrow();
  });

  it('reads each lazily computed digest once when replaying a receipt', () => {
    const digest = computeProofItemDigest(proof());
    const lazy = [digest];
    let reads = 0;
    Object.defineProperty(lazy, 0, { get() { reads++; return digest; } });
    expect(computeBatchCommitment(lazy)).toBe(computeBatchCommitment([digest]));
    expect(reads).toBe(1);
  });

  it('rejects empty batches, partial proof bytes and out-of-range epochs', () => {
    expect(() => computeProofItemDigest({ ...proof(), zkProof: '0x1' })).toThrow();
    expect(() => optimizer.commitProofs([])).toThrow();
    for (const p of [{...proof(), zkProof: '0x1' as const}, {...proof(), computationEpoch: 2n ** 256n}]) expect(() => optimizer.commitProofs([p])).toThrow();
  });
});
