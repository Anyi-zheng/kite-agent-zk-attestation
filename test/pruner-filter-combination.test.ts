import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;
const digest = ('0x' + '11'.repeat(32)) as Hex;
const NOW = 1_700_000_000_000;

const entry = (agentId: Hex, epoch: bigint, anchoredTimestamp: number): EpochArchiveEntry => ({
  agentId,
  epoch,
  anchoredTimestamp,
  attestationDigest: digest,
});

const epochs = (daemon: AttestationPrunerDaemon) =>
  daemon.getRecords().map((record) => ({ agentId: record.agentId, epoch: record.epoch }));

describe('pruner combined filters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prunes targeted records expired by age or epoch and retains every other agent', () => {
    const daemon = new AttestationPrunerDaemon(1_000);
    daemon.recordAttestation(entry(agentA, 5n, NOW - 500)); // fresh and at threshold: retained
    daemon.recordAttestation(entry(agentA, 4n, NOW - 500)); // below threshold: pruned
    daemon.recordAttestation(entry(agentA, 9n, NOW - 1_001)); // older than maxAgeMs: pruned
    daemon.recordAttestation(entry(agentB, 1n, NOW - 1_001)); // matches age and epoch but not whitelisted: retained
    daemon.recordAttestation(entry(agentB, 9n, NOW - 100)); // fresh non-target record: retained

    const filter = {
      targetAgentIds: [agentA],
      maxAgeMs: 1_000,
      retentionEpochThreshold: 5n,
    };
    const expected = {
      scannedCount: 5,
      prunedCount: 2,
      retainedCount: 3,
      prunedEpochs: [
        { agentId: agentA, epoch: 4n },
        { agentId: agentA, epoch: 9n },
      ],
    };

    const before = daemon.getRecords();
    expect(daemon.previewPrune(filter)).toEqual(expected);
    expect(daemon.getRecords()).toEqual(before);
    expect(daemon.prune(filter)).toEqual(expected);
    expect(epochs(daemon)).toEqual([
      { agentId: agentA, epoch: 5n },
      { agentId: agentB, epoch: 1n },
      { agentId: agentB, epoch: 9n },
    ]);
  });

  it('applies age and epoch as a union when no agent whitelist is given', () => {
    const daemon = new AttestationPrunerDaemon(1_000);
    daemon.recordAttestation(entry(agentA, 1n, NOW - 500)); // epoch only
    daemon.recordAttestation(entry(agentA, 9n, NOW - 1_001)); // age only
    daemon.recordAttestation(entry(agentA, 9n, NOW - 500)); // retained

    const report = daemon.prune({ maxAgeMs: 1_000, retentionEpochThreshold: 5n });
    expect(report).toEqual({
      scannedCount: 3,
      prunedCount: 2,
      retainedCount: 1,
      prunedEpochs: [
        { agentId: agentA, epoch: 1n },
        { agentId: agentA, epoch: 9n },
      ],
    });
    expect(epochs(daemon)).toEqual([{ agentId: agentA, epoch: 9n }]);
  });

  it('retains age-boundary records even when the epoch threshold is active', () => {
    const daemon = new AttestationPrunerDaemon(1_000);
    daemon.recordAttestation(entry(agentA, 9n, NOW - 1_000));
    const filter = { targetAgentIds: [agentA], maxAgeMs: 1_000, retentionEpochThreshold: 5n };

    expect(daemon.previewPrune(filter)).toEqual({
      scannedCount: 1,
      prunedCount: 0,
      retainedCount: 1,
      prunedEpochs: [],
    });
    expect(daemon.prune(filter).retainedCount).toBe(1);
    expect(daemon.getRecordCount()).toBe(1);
  });
});
