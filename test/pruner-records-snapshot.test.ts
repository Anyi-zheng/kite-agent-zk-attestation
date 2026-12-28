import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const upperAgent = ('0x' + 'AA'.repeat(32)) as Hex;
const lowerAgent = ('0x' + 'aa'.repeat(32)) as Hex;
const digest = ('0x' + '11'.repeat(32)) as Hex;
const record: EpochArchiveEntry = {
  agentId: upperAgent,
  epoch: 1n,
  anchoredTimestamp: 1_000,
  attestationDigest: digest,
};

describe('pruner returned record snapshots', () => {
  it('returns a fresh array and record copies that cannot mutate the archive', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(record);

    const listed = daemon.getRecords();
    const second = daemon.getRecords();
    expect(listed).not.toBe(second);

    (listed as EpochArchiveEntry[]).push({ ...record, epoch: 2n });
    (listed as EpochArchiveEntry[])[0] = { ...record, epoch: 3n };
    const byAgent = daemon.getRecordsByAgent(upperAgent);
    (byAgent[0] as EpochArchiveEntry).anchoredTimestamp = -1;
    (byAgent[0] as EpochArchiveEntry).agentId = lowerAgent;

    expect(daemon.getRecordCount()).toBe(1);
    expect(daemon.getRecords()).toEqual([record]);
    expect(daemon.getRecordsByAgent(lowerAgent)).toEqual([record]);
  });
});
