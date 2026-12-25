import { describe, expect, it } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import type { Hex } from 'viem';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const digest = ('0x' + '22'.repeat(32)) as Hex;
const base = {
  agentId: agent,
  epoch: 1n,
  anchoredTimestamp: 1_700_000_000_000,
  attestationDigest: digest,
};

describe('AttestationPrunerDaemon anchoredTimestamp finite positive boundaries', () => {
  it.each([
    ['zero', 0],
    ['negative', -1],
    ['negative zero', -0],
    ['NaN', Number.NaN],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
  ])('rejects %s without storing or evicting existing records', (_label, anchoredTimestamp) => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 1);
    daemon.recordAttestation(base);

    expect(() => daemon.recordAttestation({ ...base, anchoredTimestamp }))
      .toThrow('anchoredTimestamp must be a positive finite number');
    expect(daemon.getRecordCount()).toBe(1);
    expect(daemon.getRecords()).toEqual([base]);
  });
});
