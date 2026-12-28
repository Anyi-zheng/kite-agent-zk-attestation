import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

function errorFor(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected the call to throw');
}

describe('optimizer schema validation error details', () => {
  const optimizer = new SnarkRecursionOptimizer();

  it('names every missing proof field instead of repeating "Required"', () => {
    const { stateHash: _stateHash, zkProof: _zkProof, ...partial } = proof;
    expect(errorFor(() => optimizer.commitProofs([partial as AgentExecutionProof])))
      .toBe('Invalid attestation proof: stateHash: Required, zkProof: Required');
  });

  it('names the field with the wrong type', () => {
    const bad = { ...proof, computationEpoch: 5 } as unknown as AgentExecutionProof;
    expect(errorFor(() => optimizer.evaluateCompression([bad])))
      .toBe('Invalid attestation proof: computationEpoch: Expected bigint, received number');
  });

  it('does not repeat a field name already present in the custom message', () => {
    const bad = { ...proof, agentId: '0x12' } as unknown as AgentExecutionProof;
    expect(errorFor(() => optimizer.foldProofs([bad])))
      .toBe('Invalid attestation proof: agentId must be a 32-byte hex string (0x...)');
  });

  it('labels a non-object entry as the proof itself', () => {
    expect(errorFor(() => optimizer.commitProofs([null as never])))
      .toBe('Invalid attestation proof: proof: Expected object, received null');
  });
});
