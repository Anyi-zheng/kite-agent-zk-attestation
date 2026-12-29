import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agentA = ('0x' + 'Ab'.repeat(32)) as Hex;
const agentB = ('0x' + 'CD'.repeat(32)) as Hex;
const untracked = ('0x' + 'EF'.repeat(32)) as Hex;
const digest = ('0x' + '11'.repeat(32)) as Hex;

const entry = (agentId: Hex, epoch: bigint): EpochArchiveEntry => ({
  agentId,
  epoch,
  anchoredTimestamp: Date.now(),
  attestationDigest: digest,
});

describe('AttestationPrunerDaemon agent queries', () => {
  it('returns matching records in archive order with their stored casing', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA, 1n));
    daemon.recordAttestation(entry(agentB, 2n));
    daemon.recordAttestation(entry(agentA, 3n));
    daemon.recordAttestation(entry(agentB, 4n));

    const recordsA = daemon.getRecordsByAgent(agentA.toLowerCase() as Hex);
    expect(recordsA.map((record) => record.epoch)).toEqual([1n, 3n]);
    expect(recordsA.every((record) => record.agentId === agentA)).toBe(true);

    const recordsB = daemon.getRecordsByAgent(agentB);
    expect(recordsB.map((record) => record.epoch)).toEqual([2n, 4n]);
    expect(recordsB.every((record) => record.agentId === agentB)).toBe(true);

    expect(daemon.getRecordsByAgent(untracked)).toEqual([]);
  });

  it('keeps archive order for an agent after another agent is selectively pruned', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(entry(agentA, 1n));
    daemon.recordAttestation(entry(agentB, 2n));
    daemon.recordAttestation(entry(agentA, 3n));
    daemon.recordAttestation(entry(agentB, 4n));

    const report = daemon.prune({ targetAgentIds: [agentB], retentionEpochThreshold: 3n });
    expect(report.prunedEpochs).toEqual([{ agentId: agentB, epoch: 2n }]);
    expect(daemon.getRecordsByAgent(agentA).map((record) => record.epoch)).toEqual([1n, 3n]);
    expect(daemon.getRecordsByAgent(agentB).map((record) => record.epoch)).toEqual([4n]);
  });
});
