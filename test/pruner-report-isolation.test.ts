import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agent = ('0x' + 'aa'.repeat(32)) as Hex;
const digest = ('0x' + '11'.repeat(32)) as Hex;
const NOW = 1_700_000_000_000;

const entries: EpochArchiveEntry[] = [1n, 2n].map(epoch => ({
  agentId: agent,
  epoch,
  anchoredTimestamp: NOW,
  attestationDigest: digest,
}));

describe('AttestationPrunerDaemon report isolation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not expose archive state through preview reports or reuse report entries', () => {
    const daemon = new AttestationPrunerDaemon();
    for (const entry of entries) daemon.recordAttestation(entry);

    const expected = {
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId: agent, epoch: 1n }],
    };
    const preview = daemon.previewPrune({ retentionEpochThreshold: 2n });
    expect(preview).toEqual(expected);

    preview.prunedEpochs[0].epoch = 99n;
    preview.prunedEpochs[0].agentId = ('0x' + 'bb'.repeat(32)) as Hex;
    preview.prunedEpochs.push({ agentId: agent, epoch: 3n });

    expect(daemon.getRecords()).toEqual(entries);
    expect(daemon.previewPrune({ retentionEpochThreshold: 2n })).toEqual(expected);

    const pruned = daemon.prune({ retentionEpochThreshold: 2n });
    expect(pruned).toEqual(expected);
    expect(pruned.prunedEpochs).not.toBe(preview.prunedEpochs);
    expect(pruned.prunedEpochs[0]).not.toBe(preview.prunedEpochs[0]);
    expect(daemon.getRecords().map(record => record.epoch)).toEqual([2n]);
  });
});
