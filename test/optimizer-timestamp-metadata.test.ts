import { describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const baseProof: AgentExecutionProof = {
  agentId: `0x${'11'.repeat(32)}`,
  stateHash: `0x${'22'.repeat(32)}`,
  computationEpoch: 7n,
  x402ReceiptHash: `0x${'33'.repeat(32)}`,
  zkProof: `0x${'abcd'.repeat(8)}`,
};

describe('SnarkRecursionOptimizer timestamp metadata', () => {
  it('keeps item digests, batch commitment and legacy fold identical across timestamps', () => {
    const optimizer = new SnarkRecursionOptimizer();
    const reference = optimizer.commitProofs([baseProof]);
    const referenceFold = optimizer.foldProofs([baseProof]);

    for (const timestamp of [1, 1_700_000_000]) {
      const stamped: AgentExecutionProof = { ...baseProof, timestamp };
      const committed = optimizer.commitProofs([stamped]);
      expect(committed).toEqual(reference);
      expect(optimizer.foldProofs([stamped])).toEqual(referenceFold);
    }
  });

  it('counts only zkProof bytes when evaluating compression', () => {
    const optimizer = new SnarkRecursionOptimizer();
    const expected = {
      originalByteLength: 16,
      compressedByteLength: 16,
      compressionRatio: 1,
      foldedRecursionDepth: 0,
    };

    expect(optimizer.evaluateCompression([baseProof])).toEqual(expected);
    expect(optimizer.evaluateCompression([{ ...baseProof, timestamp: 1_700_000_000 }])).toEqual(expected);
  });
});
