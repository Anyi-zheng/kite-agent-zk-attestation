import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const validProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

function proofWithThrowingField(field: keyof AgentExecutionProof): AgentExecutionProof {
  const proof = { ...validProof };
  Object.defineProperty(proof, field, {
    enumerable: true,
    get() {
      throw new Error(`unreadable ${field}`);
    },
  });
  return proof;
}

function revokedProofProxy(): AgentExecutionProof {
  const { proxy, revoke } = Proxy.revocable({ ...validProof }, {});
  revoke();
  return proxy as AgentExecutionProof;
}

describe('KiteZKAttestationRelay public proof helpers with unreadable fields', () => {
  const relay = new KiteZKAttestationRelay(undefined, () => true);
  const expectedMessage = 'Invalid attestation proof: proof fields could not be read';

  it.each(['agentId', 'stateHash', 'computationEpoch', 'x402ReceiptHash', 'zkProof'] as const)(
    'rejects a proof with a throwing %s accessor using the schema error prefix',
    (field) => {
      const proof = proofWithThrowingField(field);

      expect(() => relay.computeAttestationDigest(proof)).toThrow(expectedMessage);
      expect(() => relay.generateVerifierPublicInputs(proof)).toThrow(expectedMessage);
    }
  );

  it('rejects a revoked proof proxy using the schema error prefix', () => {
    expect(() => relay.computeAttestationDigest(revokedProofProxy())).toThrow(expectedMessage);
    expect(() => relay.generateVerifierPublicInputs(revokedProofProxy())).toThrow(expectedMessage);
  });

  it('still reports ordinary schema issues with the offending field name', () => {
    const malformed = { ...validProof, zkProof: '0x123' };

    expect(() => relay.computeAttestationDigest(malformed))
      .toThrow('Invalid attestation proof: zkProof must be a non-empty hex string of whole bytes');
    expect(() => relay.generateVerifierPublicInputs(malformed))
      .toThrow('Invalid attestation proof: zkProof must be a non-empty hex string of whole bytes');
  });
});
