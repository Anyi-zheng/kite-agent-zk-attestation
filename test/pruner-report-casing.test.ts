import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const upperAgent = ('0x' + 'AA'.repeat(32)) as Hex;
const lowerAgent = ('0x' + 'aa'.repeat(32)) as Hex;
const record: EpochArchiveEntry = {
  agentId: upperAgent,
  epoch: 1n,
  anchoredTimestamp: 1_000,
  attestationDigest: ('0x' + '11'.repeat(32)) as Hex,
};

describe('pruner report agentId casing', () => {
  it('preserves the stored agentId casing in records and prune reports', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(record);

    expect(daemon.getRecords()).toEqual([record]);
    expect(daemon.getRecordsByAgent(lowerAgent)).toEqual([record]);

    const report = daemon.previewPrune({ targetAgentIds: [lowerAgent], retentionEpochThreshold: 2n });
    expect(report.prunedEpochs).toEqual([{ agentId: upperAgent, epoch: 1n }]);
    expect(daemon.prune({ targetAgentIds: [lowerAgent], retentionEpochThreshold: 2n })).toEqual(report);
  });
});
