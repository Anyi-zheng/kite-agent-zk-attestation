import { describe, it, expect } from 'vitest';
import { computeBatchCommitment } from '../src/optimizer.js';
import type { Hex } from 'viem';

const DIGEST_A: Hex = `0x${'11'.repeat(32)}`;
const DIGEST_B: Hex = `0x${'22'.repeat(32)}`;

describe('computeBatchCommitment own-slot validation', () => {
  it('rejects sparse digest arrays with empty slots', () => {
    const sparse = [DIGEST_A, DIGEST_B];
    delete sparse[1];
    expect(Object.hasOwn(sparse, 1)).toBe(false);
    expect(() => computeBatchCommitment(sparse)).toThrow(TypeError);
    expect(() => computeBatchCommitment(sparse)).toThrow('proofDigests must not contain empty slots');
  });

  it('does not read inherited Array.prototype entries for missing slots', () => {
    const sparse: Hex[] = [DIGEST_A];
    sparse.length = 2;
    const proto = Array.prototype as unknown as Record<number, Hex>;
    const hadOwn = Object.hasOwn(proto, 1);
    const descriptor = Object.getOwnPropertyDescriptor(proto, 1);
    Object.defineProperty(proto, 1, {
      value: DIGEST_B,
      configurable: true,
      writable: true,
    });
    try {
      expect(() => computeBatchCommitment(sparse)).toThrow('proofDigests must not contain empty slots');
    } finally {
      if (hadOwn && descriptor) {
        Object.defineProperty(proto, 1, descriptor);
      } else {
        delete proto[1];
      }
    }
  });
});
