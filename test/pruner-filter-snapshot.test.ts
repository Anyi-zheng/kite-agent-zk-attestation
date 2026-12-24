import { describe, it, expect } from 'vitest';
import {
  AttestationPrunerDaemon,
  type EpochArchiveEntry,
  type PruningFilter,
} from '../src/pruner.js';

const agentA = ('0x' + 'aa'.repeat(32)) as const;
const agentB = ('0x' + 'bb'.repeat(32)) as const;
const digest = ('0x' + 'cc'.repeat(32)) as const;

const entry = (agentId: string): EpochArchiveEntry => ({
  agentId: agentId as EpochArchiveEntry['agentId'],
  epoch: 1n,
  anchoredTimestamp: Date.now(),
  attestationDigest: digest,
});

const switchingFilter = (): { filter: PruningFilter; reads: () => number } => {
  let reads = 0;
  const filter = {
    retentionEpochThreshold: 2n,
    get targetAgentIds() {
      reads++;
      return reads <= 2 ? [agentA] : undefined;
    },
  } as unknown as PruningFilter;
  return { filter, reads: () => reads };
};

describe('pruner filter getter snapshot', () => {
  it('prunes only the validated target list even when the getter changes', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA));
    daemon.recordAttestation(entry(agentB));
    const { filter, reads } = switchingFilter();

    const report = daemon.prune(filter);

    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecords().map(record => record.agentId)).toEqual([agentB]);
    expect(reads()).toBe(1);
  });

  it('previews only the validated target list without mutating the archive', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA));
    daemon.recordAttestation(entry(agentB));
    const { filter, reads } = switchingFilter();

    const report = daemon.previewPrune(filter);

    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecordCount()).toBe(2);
    expect(reads()).toBe(1);
  });
});
