import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import type { Hex } from 'viem';

const agent: Hex = ('0x' + '11'.repeat(32)) as Hex;
const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

describe('AttestationPrunerDaemon capacity tie eviction', () => {
  it('evicts the earliest insertion when timestamps tie, preserving FIFO order', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 2);
    for (const epoch of [1n, 2n, 3n]) {
      daemon.recordAttestation({
        agentId: agent,
        epoch,
        anchoredTimestamp: 1_000,
        attestationDigest: digest(epoch.toString(16).padStart(2, '0')),
      });
    }

    expect(daemon.getRecordCount()).toBe(2);
    expect(daemon.getRecords().map((record) => record.epoch)).toEqual([2n, 3n]);
  });

  it('keeps the most recent insertion for capacity one with equal timestamps', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000, 1);
    for (const epoch of [1n, 2n]) {
      daemon.recordAttestation({
        agentId: agent,
        epoch,
        anchoredTimestamp: 1_000,
        attestationDigest: digest(epoch.toString(16).padStart(2, '0')),
      });
    }

    expect(daemon.getRecords().map((record) => record.epoch)).toEqual([2n]);
  });
});
