import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { type Hex } from 'viem';

const agent: Hex = '0x' + '11'.repeat(32);
const digest: Hex = '0x' + 'aa'.repeat(32);

const entry = (epoch: bigint, anchoredTimestamp: number) => ({
  agentId: agent,
  epoch,
  anchoredTimestamp,
  attestationDigest: digest,
});

describe('AttestationPrunerDaemon capacity interaction with pruning and preview', () => {
  it('frees capacity when prune removes records so later ingestion keeps retained records', () => {
    const now = Date.now();
    const daemon = new AttestationPrunerDaemon(10_000, 3);
    daemon.recordAttestation(entry(1n, now - 50_000));
    daemon.recordAttestation(entry(2n, now - 2_000));
    daemon.recordAttestation(entry(3n, now - 1_000));

    const report = daemon.prune({ maxAgeMs: 10_000 });
    expect(report).toMatchObject({ scannedCount: 3, prunedCount: 1, retainedCount: 2 });
    expect(daemon.getRecords().map(r => r.epoch)).toEqual([2n, 3n]);

    daemon.recordAttestation(entry(4n, now));
    expect(daemon.getRecordCount()).toBe(3);
    expect(daemon.getRecords().map(r => r.epoch)).toEqual([2n, 3n, 4n]);
  });

  it('does not free capacity or evict records when previewPrune only reports candidates', () => {
    const now = Date.now();
    const daemon = new AttestationPrunerDaemon(10_000, 2);
    daemon.recordAttestation(entry(1n, now - 50_000));
    daemon.recordAttestation(entry(2n, now - 1_000));

    expect(daemon.previewPrune({ maxAgeMs: 10_000 }).prunedCount).toBe(1);
    expect(daemon.getRecords().map(r => r.epoch)).toEqual([1n, 2n]);

    // Capacity is still full, so the next ingestion evicts the oldest timestamp.
    daemon.recordAttestation(entry(3n, now));
    expect(daemon.getRecordCount()).toBe(2);
    expect(daemon.getRecords().map(r => r.epoch)).toEqual([2n, 3n]);
  });
});
