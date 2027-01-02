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

const seededDaemon = (): AttestationPrunerDaemon => {
  const daemon = new AttestationPrunerDaemon();
  daemon.recordAttestation(entry(agentA));
  daemon.recordAttestation(entry(agentB));
  return daemon;
};

describe('pruner targetAgentIds entry snapshot', () => {
  it('validates and prunes with a single read of each target entry', () => {
    const daemon = seededDaemon();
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

    const report = daemon.prune({
      targetAgentIds: targetAgentIds as unknown as PruningFilter['targetAgentIds'],
      retentionEpochThreshold: 2n,
    });

    expect(reads).toBe(1);
    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecords().map(record => record.agentId)).toEqual([agentB]);
  });

  it('ignores an overridden map method when building the pruning scope', () => {
    const daemon = seededDaemon();
    const targetAgentIds: string[] = [agentA];
    Object.defineProperty(targetAgentIds, 'map', {
      value: () => [agentB],
    });

    const report = daemon.prune({
      targetAgentIds: targetAgentIds as unknown as PruningFilter['targetAgentIds'],
      retentionEpochThreshold: 2n,
    });

    expect(report.prunedEpochs).toEqual([{ agentId: agentA, epoch: 1n }]);
    expect(daemon.getRecords().map(record => record.agentId)).toEqual([agentB]);
  });
});
