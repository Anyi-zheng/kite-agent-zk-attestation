import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const digest = ('0x' + 'aa'.repeat(32)) as Hex;
const NOW = 1_700_000_000_000;
const entry = (epoch: bigint, anchoredTimestamp: number): EpochArchiveEntry => ({
  agentId: agent,
  epoch,
  anchoredTimestamp,
  attestationDigest: digest,
});

describe('pruner preview re-evaluates later state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rechecks elapsed time on prune so an entry previewed as retained can expire later', () => {
    const daemon = new AttestationPrunerDaemon(1000);
    daemon.recordAttestation(entry(1n, NOW));

    const preview = daemon.previewPrune();
    expect(preview).toEqual({
      scannedCount: 1,
      prunedCount: 0,
      retainedCount: 1,
      prunedEpochs: [],
    });
    expect(daemon.getRecordCount()).toBe(1);

    vi.setSystemTime(NOW + 1001);
    expect(daemon.previewPrune()).toMatchObject({ prunedCount: 1, retainedCount: 0 });
    // 之前的预览只是快照，不随后续时间变化。
    expect(preview).toMatchObject({ prunedCount: 0, retainedCount: 1 });
    expect(daemon.prune()).toMatchObject({
      scannedCount: 1,
      prunedCount: 1,
      retainedCount: 0,
      prunedEpochs: [{ agentId: agent, epoch: 1n }],
    });
    expect(daemon.getRecordCount()).toBe(0);
  });

  it('includes records added after a preview in the next prune', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(3n, NOW));
    const filter = { retentionEpochThreshold: 2n };

    expect(daemon.previewPrune(filter)).toEqual({
      scannedCount: 1,
      prunedCount: 0,
      retainedCount: 1,
      prunedEpochs: [],
    });

    daemon.recordAttestation(entry(1n, NOW));
    expect(daemon.previewPrune(filter)).toEqual({
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId: agent, epoch: 1n }],
    });
    expect(daemon.prune(filter)).toEqual({
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId: agent, epoch: 1n }],
    });
    expect(daemon.getRecords().map((record) => record.epoch)).toEqual([3n]);
  });
});
