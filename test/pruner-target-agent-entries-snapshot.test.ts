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

describe('pruner targetAgentIds entry snapshot', () => {
  it('validates and prunes with a single read of each entry', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA));
    daemon.recordAttestation(entry(agentB));
    let reads = 0;
    const targetAgentIds: string[] = [];
    Object.defineProperty(targetAgentIds, '0', {
      enumerable: true,
      get() {
        reads++;
        if (reads > 1) throw new Error('entry read twice');
        return agentA;
      },
    });
    targetAgentIds.length = 1;

    const report = daemon.prune({
      targetAgentIds: targetAgentIds as unknown as PruningFilter['targetAgentIds'],
      retentionEpochThreshold: 2n,
    });

    expect(reads).toBe(1);
    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecords().map((record) => record.agentId)).toEqual([agentB]);
  });

  it('does not re-read entries after validation when pruning scope changes', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA));
    daemon.recordAttestation(entry(agentB));
    let reads = 0;
    const targetAgentIds: string[] = [];
    Object.defineProperty(targetAgentIds, '0', {
      enumerable: true,
      get() {
        reads++;
        return reads === 1 ? agentA : agentB;
      },
    });
    targetAgentIds.length = 1;

    const report = daemon.previewPrune({
      targetAgentIds: targetAgentIds as unknown as PruningFilter['targetAgentIds'],
      retentionEpochThreshold: 2n,
    });

    expect(reads).toBe(1);
    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecordCount()).toBe(2);
  });

  it('rejects a non-array targetAgentIds before scanning', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA));

    expect(() => daemon.prune({ targetAgentIds: '0xaa' as unknown as PruningFilter['targetAgentIds'] }))
      .toThrow('targetAgentIds must be an array of hex strings');
    expect(daemon.getRecordCount()).toBe(1);
  });
});
