import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import type { Hex } from 'viem';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const digest = ('0x' + '22'.repeat(32)) as Hex;
const MAX_UINT256 = 2n ** 256n - 1n;

const makeDaemon = () => {
  const daemon = new AttestationPrunerDaemon();
  daemon.recordAttestation({
    agentId: agent,
    epoch: MAX_UINT256,
    anchoredTimestamp: Date.now(),
    attestationDigest: digest,
  });
  daemon.recordAttestation({
    agentId: agent,
    epoch: MAX_UINT256 - 1n,
    anchoredTimestamp: Date.now(),
    attestationDigest: digest,
  });
  return daemon;
};

describe('AttestationPrunerDaemon retentionEpochThreshold range', () => {
  it('accepts the uint256 maximum and prunes only epochs below it', () => {
    const daemon = makeDaemon();
    const report = daemon.previewPrune({ retentionEpochThreshold: MAX_UINT256 });
    expect(report.prunedCount).toBe(1);
    expect(report.prunedEpochs).toEqual([{ agentId: agent, epoch: MAX_UINT256 - 1n }]);
    expect(daemon.prune({ retentionEpochThreshold: MAX_UINT256 }).prunedCount).toBe(1);
    expect(daemon.getRecords().map((entry) => entry.epoch)).toEqual([MAX_UINT256]);
  });

  it.each([MAX_UINT256 + 1n, 2n ** 256n, 2n ** 256n + 1n])(
    'rejects out-of-range threshold %s without modifying the archive',
    (retentionEpochThreshold) => {
      const daemon = makeDaemon();
      expect(() => daemon.prune({ retentionEpochThreshold })).toThrow(
        'retentionEpochThreshold must be a non-negative bigint'
      );
      expect(() => daemon.previewPrune({ retentionEpochThreshold })).toThrow(
        'retentionEpochThreshold must be a non-negative bigint'
      );
      expect(daemon.getRecordCount()).toBe(2);
    }
  );
});
