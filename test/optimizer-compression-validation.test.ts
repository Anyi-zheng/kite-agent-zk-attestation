import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const optimizer = new SnarkRecursionOptimizer();

const validProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('SnarkRecursionOptimizer proof validation', () => {
  it.each([
    ['odd-length proof bytes', { zkProof: '0x123' }],
    ['empty proof payload', { zkProof: '0x' }],
    ['zero epoch', { computationEpoch: 0n }],
    ['epoch above uint256', { computationEpoch: 2n ** 256n }],
    ['non-bigint epoch', { computationEpoch: 1 }],
    ['malformed agent ID', { agentId: '0x12' }],
    ['missing state hash', { stateHash: undefined }],
    ['non-hex proof payload', { zkProof: '0xzz' }],
    ['negative epoch', { computationEpoch: -1n }],
  ])('rejects %s in evaluateCompression and foldProofs', (_label, override) => {
    const malformed = { ...validProof, ...override } as unknown as AgentExecutionProof;

    expect(() => optimizer.evaluateCompression([validProof, malformed])).toThrow();
    expect(() => optimizer.foldProofs([validProof, malformed])).toThrow();
  });

  it('counts only whole proof bytes after validation', () => {
    const metrics = optimizer.evaluateCompression([{ ...validProof, zkProof: '0x123456' }]);
    expect(metrics).toEqual({
      originalByteLength: 3,
      compressedByteLength: 3,
      compressionRatio: 1,
      foldedRecursionDepth: 0,
    });
  });
});
