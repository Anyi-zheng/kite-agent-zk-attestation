import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agentId = ('0x' + '11'.repeat(32)) as Hex;
const attestationDigest = ('0x' + 'aa'.repeat(32)) as Hex;
const NOW = 1_700_000_000_000;

const entry = (epoch: bigint, anchoredTimestamp: number): EpochArchiveEntry => ({
  agentId,
  epoch,
  anchoredTimestamp,
  attestationDigest,
});

const epochs = (daemon: AttestationPrunerDaemon) =>
  daemon.getRecords().map((record) => record.epoch);

describe('AttestationPrunerDaemon default retention age', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the built-in 24 hour age when no filter is provided', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(1n, NOW - 86_400_000)); // exactly at the default boundary
    daemon.recordAttestation(entry(2n, NOW - 86_400_001)); // older than the default max age

    const expected = {
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId, epoch: 2n }],
    };
    expect(daemon.previewPrune()).toEqual(expected);
    expect(daemon.previewPrune({ maxAgeMs: undefined })).toEqual(expected);
    expect(daemon.getRecordCount()).toBe(2);
    expect(daemon.prune()).toEqual(expected);
    expect(epochs(daemon)).toEqual([1n]);
  });

  it('falls back to the constructor defaultMaxAgeMs when maxAgeMs is omitted or undefined', () => {
    const daemon = new AttestationPrunerDaemon(1_000);
    daemon.recordAttestation(entry(1n, NOW - 1_000));
    daemon.recordAttestation(entry(2n, NOW - 1_001));

    const expected = {
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId, epoch: 2n }],
    };
    expect(daemon.previewPrune({ maxAgeMs: undefined })).toEqual(expected);
    expect(daemon.prune()).toEqual(expected);
    expect(epochs(daemon)).toEqual([1n]);
  });
});
