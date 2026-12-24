import { describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const lowerProof: AgentExecutionProof = {
  agentId: ('0x' + 'ab'.repeat(32)) as `0x${string}`,
  stateHash: ('0x' + 'cd'.repeat(32)) as `0x${string}`,
  computationEpoch: 7n,
  x402ReceiptHash: ('0x' + 'ef'.repeat(32)) as `0x${string}`,
  zkProof: ('0x' + 'aa'.repeat(32)) as `0x${string}`,
};

const upperProof: AgentExecutionProof = {
  ...lowerProof,
  agentId: ('0x' + 'AB'.repeat(32)) as `0x${string}`,
  stateHash: ('0x' + 'CD'.repeat(32)) as `0x${string}`,
  x402ReceiptHash: ('0x' + 'EF'.repeat(32)) as `0x${string}`,
  zkProof: ('0x' + 'AA'.repeat(32)) as `0x${string}`,
};

describe('SnarkRecursionOptimizer hex case normalization', () => {
  const optimizer = new SnarkRecursionOptimizer();

  it('produces the same item digests and commitment for upper and lower case bytes32/bytes fields', () => {
    const lower = optimizer.commitProofs([lowerProof]);
    const upper = optimizer.commitProofs([upperProof]);

    expect(upper.proofDigests).toEqual(lower.proofDigests);
    expect(upper.commitment).toBe(lower.commitment);
  });

  it.each(['agentId', 'stateHash', 'x402ReceiptHash', 'zkProof'] as const)(
    'keeps the commitment stable when only %s changes hex case',
    (field) => {
      const mixed = { ...lowerProof, [field]: upperProof[field] };
      expect(optimizer.commitProofs([mixed])).toEqual(optimizer.commitProofs([lowerProof]));
    }
  );

  it('retains the same legacy fold fields and byte compression metrics', () => {
    const lowerFold = optimizer.foldProofs([lowerProof]);
    const upperFold = optimizer.foldProofs([upperProof]);
    expect(upperFold).toEqual(lowerFold);

    expect(optimizer.evaluateCompression([upperProof]))
      .toEqual(optimizer.evaluateCompression([lowerProof]));
  });
});
