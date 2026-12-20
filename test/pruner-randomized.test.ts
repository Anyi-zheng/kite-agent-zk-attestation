import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import {
  AttestationPrunerDaemon,
  type EpochArchiveEntry,
  type PruningFilter,
  type PruningReport,
} from '../src/pruner.js';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

function pick<T>(rng: () => number, values: readonly T[]): T {
  return values[randomInt(rng, values.length)];
}

const AGENTS: readonly Hex[] = [
  ('0x' + '11'.repeat(32)) as Hex,
  ('0x' + 'aa'.repeat(32)) as Hex,
  ('0x' + 'Ab'.repeat(32)) as Hex,
];

function expectedCapacity(records: readonly EpochArchiveEntry[], capacity?: number): EpochArchiveEntry[] {
  if (capacity === undefined) return records.map((record) => ({ ...record }));
  const model: EpochArchiveEntry[] = [];
  for (const record of records) {
    model.push({ ...record });
    while (model.length > capacity) {
      let oldest = 0;
      for (let i = 1; i < model.length; i++) {
        if (model[i].anchoredTimestamp < model[oldest].anchoredTimestamp) oldest = i;
      }
      model.splice(oldest, 1);
    }
  }
  return model;
}

function expectedScan(
  archive: readonly EpochArchiveEntry[],
  filter: PruningFilter,
  defaultMaxAgeMs: number,
  now: number
): { report: PruningReport; retained: EpochArchiveEntry[] } {
  const maxAgeMs = filter.maxAgeMs ?? defaultMaxAgeMs;
  const threshold = filter.retentionEpochThreshold;
  const targets = filter.targetAgentIds
    ? new Set(filter.targetAgentIds.map((id) => id.toLowerCase()))
    : undefined;
  const prunedEpochs: PruningReport['prunedEpochs'] = [];
  const retained: EpochArchiveEntry[] = [];

  for (const item of archive) {
    const matchesAgent = !targets || targets.has(item.agentId.toLowerCase());
    const expiredByAge = now - item.anchoredTimestamp > maxAgeMs;
    const expiredByEpoch = threshold !== undefined && item.epoch < threshold;
    if (matchesAgent && (expiredByAge || expiredByEpoch)) {
      prunedEpochs.push({ agentId: item.agentId, epoch: item.epoch });
    } else {
      retained.push({ ...item });
    }
  }

  return {
    report: {
      scannedCount: archive.length,
      prunedCount: prunedEpochs.length,
      retainedCount: retained.length,
      prunedEpochs,
    },
    retained,
  };
}

function randomFilter(rng: () => number): PruningFilter {
  const filter: PruningFilter = {};
  if (rng() < 0.8) filter.maxAgeMs = pick(rng, [0, 200, 500, 1000, 2000]);
  if (rng() < 0.75) filter.retentionEpochThreshold = pick(rng, [0n, 2n, 4n, 6n, 9n, 12n]);
  if (rng() < 0.6) {
    const selected = AGENTS.filter(() => rng() < 0.6).map((id) =>
      rng() < 0.5 ? id : (id.toUpperCase().replace('0X', '0x') as Hex)
    );
    filter.targetAgentIds = selected;
  }
  return filter;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AttestationPrunerDaemon randomized invariants', () => {
  it('matches a reference model for capacity eviction across arbitrary insert orders', () => {
    const rng = mulberry32(0x5eed2222);

    for (let scenario = 0; scenario < 80; scenario++) {
      const capacity = 1 + randomInt(rng, 4);
      const daemon = new AttestationPrunerDaemon(10_000, capacity);
      const recorded: EpochArchiveEntry[] = [];
      const count = 1 + randomInt(rng, 14);

      for (let i = 0; i < count; i++) {
        const entry: EpochArchiveEntry = {
          agentId: pick(rng, AGENTS),
          epoch: BigInt(1 + randomInt(rng, 10)),
          anchoredTimestamp: pick(rng, [100, 100, 200, 200, 300, 400]),
          attestationDigest: ('0x' + (i + 1).toString(16).padStart(64, '0')) as Hex,
        };
        recorded.push(entry);
        daemon.recordAttestation(entry);
        expect(daemon.getRecords()).toEqual(expectedCapacity(recorded, capacity));
        expect(daemon.getRecordCount()).toBe(Math.min(recorded.length, capacity));
      }
    }
  });

  it('matches a reference model for combined retention filters and preview/prune parity', () => {
    const rng = mulberry32(0x5eed3333);

    for (let scenario = 0; scenario < 70; scenario++) {
      const now = 10_000;
      vi.spyOn(Date, 'now').mockReturnValue(now);
      const defaultMaxAgeMs = pick(rng, [300, 700, 1500, 86_400_000]);
      const capacity = rng() < 0.5 ? undefined : 2 + randomInt(rng, 4);
      const daemon = new AttestationPrunerDaemon(defaultMaxAgeMs, capacity);
      const recorded: EpochArchiveEntry[] = [];
      const count = randomInt(rng, 16);

      for (let i = 0; i < count; i++) {
        const ageOffset = pick(rng, [-500, 0, 500, 700, 701, 1500, 1501, 3000, 5000]);
        const entry: EpochArchiveEntry = {
          agentId: pick(rng, AGENTS),
          epoch: BigInt(1 + randomInt(rng, 12)),
          anchoredTimestamp: now - ageOffset,
          attestationDigest: ('0x' + (i + 1).toString(16).padStart(64, '0')) as Hex,
        };
        recorded.push(entry);
        daemon.recordAttestation(entry);
      }

      let currentArchive = expectedCapacity(recorded, capacity);
      expect(daemon.getRecords()).toEqual(currentArchive);

      for (let filterRun = 0; filterRun < 3; filterRun++) {
        const filter = randomFilter(rng);
        const expected = expectedScan(currentArchive, filter, defaultMaxAgeMs, now);

        expect(daemon.previewPrune(filter)).toEqual(expected.report);
        expect(daemon.getRecords()).toEqual(currentArchive);

        expect(daemon.prune(filter)).toEqual(expected.report);
        currentArchive = expected.retained;
        expect(daemon.getRecords()).toEqual(currentArchive);
        expect(daemon.getRecordCount()).toBe(currentArchive.length);
        expect(daemon.previewPrune(filter)).toEqual({
          scannedCount: currentArchive.length,
          prunedCount: 0,
          retainedCount: currentArchive.length,
          prunedEpochs: [],
        });
      }
    }
  });
});
