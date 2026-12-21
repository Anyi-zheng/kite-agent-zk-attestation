import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';
import type { Hex } from 'viem';

const base: EpochArchiveEntry = {
  agentId: ('0x' + '11'.repeat(32)) as Hex,
  epoch: 1n,
  anchoredTimestamp: Date.now(),
  attestationDigest: ('0x' + '22'.repeat(32)) as Hex,
};

describe('AttestationPrunerDaemon.recordAttestation anchoredTimestamp validation', () => {
  it.each([
    ['numeric string', '1700000000000'],
    ['null', null],
    ['boolean', true],
    ['bigint', 1700000000000n],
    ['object', {}],
  ])('rejects non-number anchoredTimestamp %s without storing it', (_label, anchoredTimestamp) => {
    const daemon = new AttestationPrunerDaemon();
    expect(() => daemon.recordAttestation({ ...base, anchoredTimestamp: anchoredTimestamp as never }))
      .toThrow('positive finite number');
    expect(daemon.getRecordCount()).toBe(0);
  });

  it('accepts a positive finite fractional timestamp', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation({ ...base, anchoredTimestamp: 1.5 });
    expect(daemon.getRecordCount()).toBe(1);
  });
});
