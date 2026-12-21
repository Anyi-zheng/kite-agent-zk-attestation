import { describe, expect, it } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { type Hex } from 'viem';

const agentId = ('0x' + '11'.repeat(32)) as Hex;
const attestationDigest = ('0x' + '22'.repeat(32)) as Hex;

describe('AttestationPrunerDaemon capacity validation boundaries', () => {
  it('accepts the largest safe integer capacity and keeps records', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, Number.MAX_SAFE_INTEGER);
    daemon.recordAttestation({
      agentId,
      epoch: 1n,
      anchoredTimestamp: Date.now(),
      attestationDigest,
    });
    expect(daemon.getRecordCount()).toBe(1);
  });

  it.each([
    ['an unsafe integer above the safe range', Number.MAX_SAFE_INTEGER + 1],
    ['an unsafe integer below the safe range', Number.MIN_SAFE_INTEGER],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
    ['a numeric string', '3'],
    ['a bigint', 3n],
    ['a boolean', true],
    ['null', null],
  ])('rejects %s at construction', (_label, capacity) => {
    expect(() => new AttestationPrunerDaemon(86_400_000, capacity as never))
      .toThrow('positive safe integer');
  });
});
