import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const optimizer = new SnarkRecursionOptimizer();

const validProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x' + '12'.repeat(32),
};

const otherProof: AgentExecutionProof = {
  ...validProof,
  computationEpoch: 2n,
  zkProof: '0x' + '34'.repeat(16),
};

describe('SnarkRecursionOptimizer array method overrides', () => {
  it('commitProofs ignores an overridden map method and hashes the real slots', () => {
    const proofs = [validProof, otherProof];
    (proofs as unknown as { map: () => string[] }).map = () => ['0x' + 'ff'.repeat(32)];

    const actual = optimizer.commitProofs(proofs);
    const expected = optimizer.commitProofs([validProof, otherProof]);
    expect(actual).toEqual(expected);
    expect(actual.proofDigests).toHaveLength(2);
  });

  it('commitProofs still rejects malformed slots when map would hide them', () => {
    const malformed = { ...validProof, computationEpoch: '1' } as unknown as AgentExecutionProof;
    const proofs = [malformed];
    (proofs as unknown as { map: () => string[] }).map = () => ['0x' + 'aa'.repeat(32)];

    expect(() => optimizer.commitProofs(proofs)).toThrow('Invalid attestation proof');
  });

  it('evaluateCompression ignores an overridden reduce method and counts real slots', () => {
    const proofs = [validProof, otherProof];
    (proofs as unknown as { reduce: () => number }).reduce = () => 0;

    expect(optimizer.evaluateCompression(proofs)).toEqual({
      originalByteLength: 48,
      compressedByteLength: 48,
      compressionRatio: 1,
      foldedRecursionDepth: 0,
    });
  });

  it('foldProofs ignores overridden map and reduce methods', () => {
    const proofs = [validProof];
    (proofs as unknown as { map: () => string[]; reduce: () => number }).map = () => [];
    (proofs as unknown as { reduce: () => number }).reduce = () => 0;

    const folded = optimizer.foldProofs(proofs);
    const expected = optimizer.commitProofs([validProof]);
    expect(folded.subProofDigests).toEqual(expected.proofDigests);
    expect(folded.nodeId).toBe(expected.commitment);
  });

  it('reads each proof slot once before hashing', () => {
    let reads = 0;
    const proofs: AgentExecutionProof[] = [];
    Object.defineProperty(proofs, 0, {
      enumerable: true,
      get() {
        reads++;
        return reads === 1 ? validProof : otherProof;
      },
    });
    proofs.length = 1;

    const committed = optimizer.commitProofs(proofs);
    expect(committed).toEqual(optimizer.commitProofs([validProof]));
    expect(reads).toBe(1);
  });
});
