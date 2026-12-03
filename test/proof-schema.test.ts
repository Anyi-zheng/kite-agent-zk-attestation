import { describe, it, expect } from 'vitest';
import { zeroHash } from 'viem';
import { AgentExecutionProofSchema } from '../src/types.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const base = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
};

describe('AgentExecutionProofSchema zkProof', () => {
  it('accepts non-empty whole-byte hex', () => {
    expect(AgentExecutionProofSchema.safeParse({ ...base, zkProof: '0x12ab' }).success).toBe(true);
  });

  it.each(['0x', '0x123', '0xabc'])('rejects empty or odd-length proof %s', zkProof => {
    expect(AgentExecutionProofSchema.safeParse({ ...base, zkProof }).success).toBe(false);
  });

  it('relay rejects an odd-length proof before calling the verifier', async () => {
    let called = false;
    const relay = new KiteZKAttestationRelay(undefined, () => { called = true; return true; });
    const result = await relay.verifyAttestationProof({ ...base, zkProof: '0x123' });
    expect(result.valid).toBe(false);
    expect(called).toBe(false);
  });
});

describe('AgentExecutionProofSchema zero sentinels', () => {
  const proof = { ...base, zkProof: '0x12ab' };

  it.each(['agentId', 'stateHash'] as const)('rejects a zero %s', field => {
    const result = AgentExecutionProofSchema.safeParse({ ...proof, [field]: zeroHash });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(`${field} must not be the zero sentinel`);
    }
  });

  it('still accepts proofs with non-zero identifiers', () => {
    expect(AgentExecutionProofSchema.safeParse(proof).success).toBe(true);
  });

  it.each(['agentId', 'stateHash'] as const)(
    'refuses to compute a digest for a zero %s',
    field => {
      const relay = new KiteZKAttestationRelay(undefined, () => true);
      expect(() => relay.computeAttestationDigest({ ...proof, [field]: zeroHash }))
        .toThrow(`${field} must not be the zero sentinel`);
    }
  );

  it('rejects both sentinels before calling the verifier and tracks no agent', async () => {
    let calls = 0;
    const relay = new KiteZKAttestationRelay(undefined, () => { calls++; return true; });
    for (const field of ['agentId', 'stateHash'] as const) {
      const result = await relay.verifyAttestationProof({ ...proof, [field]: zeroHash });
      expect(result.valid).toBe(false);
      expect(result.rejectionReason).toContain(`${field} must not be the zero sentinel`);
      expect(result.attestationDigest).toBe(zeroHash);
    }
    expect(calls).toBe(0);
    expect(relay.knownAgentCount()).toBe(0);
  });
});
