import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const attestationDigest = ('0x' + 'aa'.repeat(32)) as Hex;
const entry = (epoch: bigint, anchoredTimestamp: number): EpochArchiveEntry => ({
  agentId: agent,
  epoch,
  anchoredTimestamp,
  attestationDigest,
});
const epochs = (daemon: AttestationPrunerDaemon) => daemon.getRecords().map(record => record.epoch);

describe('pruner capacity boundary', () => {
  it('drops a newly ingested record that is older than every retained record', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 2);
    daemon.recordAttestation(entry(1n, 2_000));
    daemon.recordAttestation(entry(2n, 3_000));
    daemon.recordAttestation(entry(3n, 1_000));

    expect(epochs(daemon)).toEqual([1n, 2n]);
    expect(daemon.getRecordCount()).toBe(2);
  });

  it('keeps the newest record when the capacity is one', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 1);
    daemon.recordAttestation(entry(1n, 2_000));
    daemon.recordAttestation(entry(2n, 1_000));

    expect(epochs(daemon)).toEqual([1n]);
  });

  it('evicts the oldest record when a newer record exceeds capacity', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 2);
    daemon.recordAttestation(entry(1n, 1_000));
    daemon.recordAttestation(entry(2n, 2_000));
    daemon.recordAttestation(entry(3n, 3_000));

    expect(epochs(daemon)).toEqual([2n, 3n]);
  });
});
