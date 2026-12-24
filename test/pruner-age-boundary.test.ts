import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const attestationDigest = ('0x' + 'aa'.repeat(32)) as Hex;
const NOW = 1_700_000_000_000;
const entry = (epoch: bigint, anchoredTimestamp: number): EpochArchiveEntry => ({
  agentId: agent,
  epoch,
  anchoredTimestamp,
  attestationDigest,
});

describe('pruner age boundary', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retains an entry exactly at maxAgeMs and prunes one millisecond older', () => {
    const daemon = new AttestationPrunerDaemon(1000);
    daemon.recordAttestation(entry(1n, NOW - 1000));
    daemon.recordAttestation(entry(2n, NOW - 1001));

    const expected = {
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId: agent, epoch: 2n }],
    };
    expect(daemon.previewPrune({ maxAgeMs: 1000 })).toEqual(expected);
    expect(daemon.getRecordCount()).toBe(2);
    expect(daemon.prune({ maxAgeMs: 1000 })).toEqual(expected);
    expect(daemon.getRecords().map(record => record.epoch)).toEqual([1n]);
  });

  it('retains future timestamps instead of treating the negative age as expired', () => {
    const daemon = new AttestationPrunerDaemon(1000);
    daemon.recordAttestation(entry(3n, NOW + 5000));

    expect(daemon.previewPrune({ maxAgeMs: 1000 })).toMatchObject({ prunedCount: 0, retainedCount: 1 });
    expect(daemon.previewPrune()).toMatchObject({ prunedCount: 0, retainedCount: 1 });
  });
});
