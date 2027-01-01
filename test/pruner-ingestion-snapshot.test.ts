import { describe, expect, it } from 'vitest';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const expected: EpochArchiveEntry = {
  agentId: '0xaa', epoch: 1n, anchoredTimestamp: 1_000, attestationDigest: '0xbb',
};

function makeReadOnceEntry(overrides: Partial<EpochArchiveEntry> = {}): {
  entry: EpochArchiveEntry;
  reads: Record<keyof EpochArchiveEntry, number>;
} {
  const reads: Record<keyof EpochArchiveEntry, number> = {
    agentId: 0, epoch: 0, anchoredTimestamp: 0, attestationDigest: 0,
  };
  const entry: EpochArchiveEntry = {
    get agentId() { return ++reads.agentId === 1 ? (overrides.agentId ?? expected.agentId) : '0xcc'; },
    get epoch() { return ++reads.epoch === 1 ? (overrides.epoch ?? expected.epoch) : 0n; },
    get anchoredTimestamp() {
      return ++reads.anchoredTimestamp === 1 ? (overrides.anchoredTimestamp ?? expected.anchoredTimestamp) : -1;
    },
    get attestationDigest() {
      return ++reads.attestationDigest === 1 ? (overrides.attestationDigest ?? expected.attestationDigest) : '0xdd';
    },
  };
  return { entry, reads };
}

describe('pruner ingestion snapshots', () => {
  it('retains interface fields exposed by prototype getters', () => {
    // TypeScript 允许类 getter 实现接口；不能因字段不枚举而丢掉已验证的归档元数据。
    class Entry implements EpochArchiveEntry {
      get agentId() { return expected.agentId; }
      get epoch() { return expected.epoch; }
      get anchoredTimestamp() { return expected.anchoredTimestamp; }
      get attestationDigest() { return expected.attestationDigest; }
    }
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(new Entry());
    expect(daemon.getRecords()).toEqual([expected]);
    expect(daemon.getRecordsByAgent(expected.agentId)).toEqual([expected]);
    expect(daemon.prune({ retentionEpochThreshold: 2n }).prunedEpochs)
      .toEqual([{ agentId: expected.agentId, epoch: 1n }]);
  });

  it('validates and stores the same single reading of every declared field', () => {
    const { entry, reads } = makeReadOnceEntry();
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry);
    expect(reads).toEqual({ agentId: 1, epoch: 1, anchoredTimestamp: 1, attestationDigest: 1 });
    expect(daemon.getRecords()).toEqual([expected]);
  });

  it('rejects an invalid captured value without replacing an existing record', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 1);
    daemon.recordAttestation({ ...expected });
    const { entry, reads } = makeReadOnceEntry({ anchoredTimestamp: Number.NaN });
    expect(() => daemon.recordAttestation(entry)).toThrow('anchoredTimestamp must be a positive finite number');
    expect(reads.anchoredTimestamp).toBe(1);
    expect(daemon.getRecords()).toEqual([expected]);
  });

  it('preserves ordinary record values and input/output isolation', () => {
    const daemon = new AttestationPrunerDaemon();
    const entry = { ...expected };
    daemon.recordAttestation(entry);
    entry.epoch = 99n;
    const returned = daemon.getRecordsByAgent(expected.agentId);
    returned[0].anchoredTimestamp = -1;
    expect(daemon.getRecords()).toEqual([expected]);
  });
});
