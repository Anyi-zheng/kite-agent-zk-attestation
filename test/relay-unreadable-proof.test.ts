import { describe, expect, it } from 'vitest';
import { zeroHash } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const baseProof = {
  agentId: `0x${'11'.repeat(32)}`,
  stateHash: `0x${'22'.repeat(32)}`,
  computationEpoch: 1n,
  x402ReceiptHash: `0x${'33'.repeat(32)}`,
  zkProof: '0x1234',
};

describe('KiteZKAttestationRelay unreadable proof fields', () => {
  it.each(['agentId', 'stateHash', 'computationEpoch', 'x402ReceiptHash', 'zkProof'] as const)(
    'returns an invalid result when reading %s throws',
    async (field) => {
      let verifierCalls = 0;
      const relay = new KiteZKAttestationRelay(undefined, () => {
        verifierCalls++;
        return true;
      });
      const proof = { ...baseProof };
      Object.defineProperty(proof, field, {
        enumerable: true,
        get() {
          throw new Error(`unreadable ${field}`);
        },
      });

      const result = await relay.verifyAttestationProof(proof);

      expect(result).toEqual({
        valid: false,
        attestationDigest: zeroHash,
        epoch: 0n,
        agentId: zeroHash,
        rejectionReason: 'Schema validation failed: proof fields could not be read',
      });
      expect(verifierCalls).toBe(0);
      expect(relay.knownAgentCount()).toBe(0);
    }
  );

  it('returns an invalid result for a revoked proxy without throwing', async () => {
    const { proxy, revoke } = Proxy.revocable({ ...baseProof }, {});
    revoke();
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    const result = await relay.verifyAttestationProof(proxy);

    expect(result.valid).toBe(false);
    expect(result.attestationDigest).toBe(zeroHash);
    expect(result.agentId).toBe(zeroHash);
    expect(result.epoch).toBe(0n);
    expect(relay.knownAgentCount()).toBe(0);
  });
});
