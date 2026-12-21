import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type PruningFilter } from '../src/pruner.js';

const agentId = ('0x' + '11'.repeat(32)) as Hex;
const digest = ('0x' + 'aa'.repeat(32)) as Hex;

describe('AttestationPrunerDaemon readonly inputs', () => {
  it('accepts frozen entries without mutating or sharing the caller object', () => {
    const now = Date.now();
    const entry = Object.freeze({
      agentId,
      epoch: 1n,
      anchoredTimestamp: now,
      attestationDigest: digest,
    } as const);
    const daemon = new AttestationPrunerDaemon(60_000);

    daemon.recordAttestation(entry);

    expect(Object.isFrozen(entry)).toBe(true);
    expect(daemon.getRecords()).toEqual([{
      agentId,
      epoch: 1n,
      anchoredTimestamp: now,
      attestationDigest: digest,
    }]);
    expect(daemon.previewPrune({ retentionEpochThreshold: 2n }).prunedCount).toBe(1);
  });

  it('accepts a frozen filter with a readonly targetAgentIds list', () => {
    const daemon = new AttestationPrunerDaemon(60_000);
    daemon.recordAttestation({
      agentId,
      epoch: 1n,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    });
    daemon.recordAttestation({
      agentId: ('0x' + '22'.repeat(32)) as Hex,
      epoch: 2n,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    });

    const targetAgentIds = Object.freeze([agentId] as const);
    const filter = Object.freeze({
      targetAgentIds,
      retentionEpochThreshold: 2n,
    } satisfies Readonly<PruningFilter>);

    const preview = daemon.previewPrune(filter);
    expect(preview).toEqual({
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId, epoch: 1n }],
    });
    expect(Object.isFrozen(filter)).toBe(true);
    expect(Object.isFrozen(targetAgentIds)).toBe(true);
    expect(daemon.getRecordCount()).toBe(2);
    expect(daemon.prune(filter)).toEqual(preview);
    expect(daemon.getRecords().map((record) => record.agentId)).toEqual([('0x' + '22'.repeat(32)) as Hex]);
  });
});
