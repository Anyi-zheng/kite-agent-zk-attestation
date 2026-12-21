import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const digest = `0x${'11'.repeat(32)}`;
const proof = {
  agentId: digest,
  stateHash: digest,
  computationEpoch: 1n,
  x402ReceiptHash: digest,
  zkProof: '0x1234',
};

describe('KiteZKAttestationRelay.computeAttestationDigest validation errors', () => {
  const relay = new KiteZKAttestationRelay(undefined, () => true);
  const errorFor = (raw: unknown): string => {
    try {
      relay.computeAttestationDigest(raw as never);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error('expected computeAttestationDigest to throw');
  };

  it('names every missing field', () => {
    const { stateHash, zkProof, ...partial } = proof;
    expect(errorFor(partial)).toBe(
      'Invalid attestation proof: stateHash: Required, zkProof: Required'
    );
  });

  it('names the field that has the wrong type', () => {
    expect(errorFor({ ...proof, computationEpoch: 5 })).toBe(
      'Invalid attestation proof: computationEpoch: Expected bigint, received number'
    );
  });

  it('does not repeat a field name already present in the message', () => {
    expect(errorFor({ ...proof, agentId: '0x12' })).toBe(
      'Invalid attestation proof: agentId must be a 32-byte hex string (0x...)'
    );
  });

  it('labels a non-object payload as the proof itself', () => {
    expect(errorFor(null)).toBe(
      'Invalid attestation proof: proof: Expected object, received null'
    );
  });
});
