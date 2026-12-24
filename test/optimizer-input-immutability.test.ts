import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
});

describe('optimizer caller-input immutability', () => {
  const optimizer = new SnarkRecursionOptimizer();

  it('accepts frozen proofs without changing values or order', () => {
    const first = proofAt(1n);
    const second = proofAt(2n);
    const frozen = Object.freeze([Object.freeze(second), Object.freeze(first)]);
    const before = frozen.map(proof => ({ ...proof }));

    const { proofDigests } = optimizer.commitProofs(frozen as unknown as AgentExecutionProof[]);
    expect(proofDigests).toEqual(optimizer.commitProofs([second, first]).proofDigests);
    expect(optimizer.foldProofs(frozen as unknown as AgentExecutionProof[]).subProofDigests).toEqual(proofDigests);
    expect(optimizer.evaluateCompression(frozen as unknown as AgentExecutionProof[]).originalByteLength).toBe(4);

    expect(frozen[0]).toBe(second);
    expect(frozen[1]).toBe(first);
    expect(frozen).toEqual(before);
  });

  it('does not add fields to the caller proof objects', () => {
    const proof = proofAt(3n);
    const keys = Object.keys(proof).sort();

    optimizer.commitProofs([proof]);
    optimizer.foldProofs([proof]);
    optimizer.evaluateCompression([proof]);

    expect(Object.keys(proof).sort()).toEqual(keys);
    expect(proof).toEqual(proofAt(3n));
  });
});
