import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const baseProof = {
  agentId: `0x${'11'.repeat(32)}`,
  stateHash: `0x${'22'.repeat(32)}`,
  computationEpoch: 1n,
  x402ReceiptHash: `0x${'33'.repeat(32)}`,
  zkProof: '0x1234',
};

const fields = ['agentId', 'stateHash', 'computationEpoch', 'x402ReceiptHash', 'zkProof'] as const;

describe('KiteZKAttestationRelay digest/public-input encoding with unreadable proofs', () => {
  const relay = new KiteZKAttestationRelay(undefined, () => true);

  it.each(fields)('throws a domain validation error when reading %s throws', (field) => {
    const proof = { ...baseProof };
    Object.defineProperty(proof, field, {
      enumerable: true,
      get() {
        throw new Error(`unreadable ${field}`);
      },
    });

    for (const call of [
      () => relay.computeAttestationDigest(proof as never),
      () => relay.generateVerifierPublicInputs(proof as never),
    ]) {
      expect(call).toThrow('Invalid attestation proof: proof fields could not be read');
    }
  });

  it('throws a domain validation error for a revoked proxy', () => {
    const { proxy, revoke } = Proxy.revocable({ ...baseProof }, {});
    revoke();

    expect(() => relay.computeAttestationDigest(proxy as never)).toThrow(
      'Invalid attestation proof: proof fields could not be read'
    );
    expect(() => relay.generateVerifierPublicInputs(proxy as never)).toThrow(
      'Invalid attestation proof: proof fields could not be read'
    );
  });

  it('keeps ordinary schema validation errors unchanged', () => {
    expect(() => relay.computeAttestationDigest({ ...baseProof, computationEpoch: 5 } as never)).toThrow(
      /^Invalid attestation proof:/
    );
  });
});
