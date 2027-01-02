import { describe, expect, it } from 'vitest';
import { AgentExecutionProofSchema } from '../src/types.js';

const validProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('AgentExecutionProofSchema runtime type guards', () => {
  it('accepts a complete valid proof', () => {
    expect(AgentExecutionProofSchema.safeParse(validProof).success).toBe(true);
  });

  it.each([
    ['number', 123],
    ['null', null],
    ['undefined', undefined],
    ['boolean', true],
    ['object', {}],
    ['array', ['0x1234']],
  ])('rejects a non-string zkProof (%s) without coercing it', (_label, zkProof) => {
    const result = AgentExecutionProofSchema.safeParse({ ...validProof, zkProof });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(issue => issue.path.join('.') === 'zkProof')).toBe(true);
    }
  });

  it.each([
    ['string', '1'],
    ['number', 1],
    ['null', null],
    ['undefined', undefined],
    ['boolean', true],
    ['object', {}],
  ])('rejects a non-bigint computationEpoch (%s) without coercing it', (_label, computationEpoch) => {
    const result = AgentExecutionProofSchema.safeParse({ ...validProof, computationEpoch });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(issue => issue.path.join('.') === 'computationEpoch')).toBe(true);
    }
  });

  it.each([
    ['string', '1700000000'],
    ['null', null],
    ['boolean', false],
    ['object', {}],
  ])('rejects a non-number timestamp (%s) without coercing it', (_label, timestamp) => {
    const result = AgentExecutionProofSchema.safeParse({ ...validProof, timestamp });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(issue => issue.path.join('.') === 'timestamp')).toBe(true);
    }
  });
});
