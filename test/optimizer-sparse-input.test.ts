import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof = (epoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: epoch,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x' + '12'.repeat(32),
});

/** An array whose middle slot is a hole, representing malformed JSON/array input. */
function sparseProofs(): AgentExecutionProof[] {
  const proofs = [proof(1n), proof(2n), proof(3n)];
  delete proofs[1];
  return proofs;
}

/** An array whose final slot is a hole, ensuring trailing holes are not ignored. */
function trailingSparseProofs(): AgentExecutionProof[] {
  const proofs = [proof(1n), proof(2n), proof(3n)];
  delete proofs[2];
  return proofs;
}

describe('SnarkRecursionOptimizer sparse proof arrays', () => {
  const optimizer = new SnarkRecursionOptimizer();

  it('confirms the fixture really is sparse', () => {
    const proofs = sparseProofs();
    expect(proofs).toHaveLength(3);
    expect(Object.hasOwn(proofs, 1)).toBe(false);
  });

  it.each([
    ['evaluateCompression', (inputs: AgentExecutionProof[]) => optimizer.evaluateCompression(inputs)],
    ['commitProofs', (inputs: AgentExecutionProof[]) => optimizer.commitProofs(inputs)],
    ['foldProofs', (inputs: AgentExecutionProof[]) => optimizer.foldProofs(inputs)],
  ])('%s rejects empty slots instead of skipping them', (_name, operation) => {
    expect(() => operation(sparseProofs())).toThrow(TypeError);
    expect(() => operation(sparseProofs())).toThrow('proofs must not contain empty slots');
  });

  it.each([
    ['evaluateCompression', (inputs: AgentExecutionProof[]) => optimizer.evaluateCompression(inputs)],
    ['commitProofs', (inputs: AgentExecutionProof[]) => optimizer.commitProofs(inputs)],
    ['foldProofs', (inputs: AgentExecutionProof[]) => optimizer.foldProofs(inputs)],
  ])('%s rejects a trailing empty slot', (_name, operation) => {
    const proofs = trailingSparseProofs();
    expect(proofs).toHaveLength(3);
    expect(Object.hasOwn(proofs, 2)).toBe(false);
    expect(() => operation(proofs)).toThrow(TypeError);
    expect(() => operation(proofs)).toThrow('proofs must not contain empty slots');
  });

  it('still accepts dense arrays with the same proofs', () => {
    const dense = [proof(1n), proof(2n), proof(3n)];
    expect(optimizer.evaluateCompression(dense).originalByteLength).toBe(96);
    expect(optimizer.commitProofs(dense).proofDigests).toHaveLength(3);
  });
});
