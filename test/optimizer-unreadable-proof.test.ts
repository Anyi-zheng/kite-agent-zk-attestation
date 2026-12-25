import { describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const validProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

function proofWithThrowingField(): AgentExecutionProof {
  const proof = { ...validProof };
  Object.defineProperty(proof, 'zkProof', {
    enumerable: true,
    get() {
      throw new Error('unreadable payload');
    },
  });
  return proof;
}

function revokedProofProxy(): AgentExecutionProof {
  const { proxy, revoke } = Proxy.revocable({ ...validProof }, {});
  revoke();
  return proxy as AgentExecutionProof;
}

describe('SnarkRecursionOptimizer unreadable proof fields', () => {
  const optimizer = new SnarkRecursionOptimizer();
  const expectedMessage = 'Invalid attestation proof: proof fields could not be read';

  it.each([
    ['a throwing field accessor', proofWithThrowingField],
    ['a revoked proxy', revokedProofProxy],
  ])('reports %s through every proof entry point with the schema error prefix', (_label, makeProof) => {
    expect(() => optimizer.evaluateCompression([makeProof()])).toThrow(expectedMessage);
    expect(() => optimizer.commitProofs([makeProof()])).toThrow(expectedMessage);
    expect(() => optimizer.foldProofs([makeProof()])).toThrow(expectedMessage);
  });

  it('does not mask the readable proofs in a batch when another entry is unreadable', () => {
    expect(() => optimizer.commitProofs([validProof, proofWithThrowingField()])).toThrow(expectedMessage);
    expect(() => optimizer.evaluateCompression([validProof, revokedProofProxy()])).toThrow(expectedMessage);
  });
});
