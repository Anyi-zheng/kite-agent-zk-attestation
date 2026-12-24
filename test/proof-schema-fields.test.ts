import { describe, it, expect } from 'vitest';
import { AgentExecutionProofSchema } from '../src/types.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const valid = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

const malformedValues = [
  ['non-string', 123],
  ['missing 0x prefix', '11'.repeat(32)],
  ['31-byte value', '0x' + '11'.repeat(31)],
  ['33-byte value', '0x' + '11'.repeat(33)],
  ['odd-length hex', '0x' + '1'.repeat(63)],
  ['non-hex characters', '0x' + 'gg'.repeat(32)],
] as const;

describe('AgentExecutionProofSchema 32-byte identifiers', () => {
  for (const field of ['agentId', 'stateHash', 'x402ReceiptHash'] as const) {
    it.each(malformedValues)(`rejects %s with %s`, (_label, value) => {
      expect(AgentExecutionProofSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
    });
  }

  it('relay rejects malformed identifiers before invoking the verifier', async () => {
    let called = false;
    const relay = new KiteZKAttestationRelay(undefined, () => {
      called = true;
      return true;
    });
    for (const field of ['agentId', 'stateHash', 'x402ReceiptHash'] as const) {
      const result = await relay.verifyAttestationProof({ ...valid, [field]: '0x1234' });
      expect(result.valid).toBe(false);
      expect(result.rejectionReason).toContain('Schema validation failed');
      expect(result.rejectionReason).toContain(field);
    }
    expect(called).toBe(false);
  });
});
