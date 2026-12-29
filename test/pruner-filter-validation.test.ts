import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import type { Hex } from 'viem';

const agent: Hex = '0x' + '11'.repeat(32);
const digest: Hex = '0x' + 'aa'.repeat(32);
const entry = { agentId: agent, epoch: 1n, anchoredTimestamp: 1, attestationDigest: digest };

describe('AttestationPrunerDaemon filter validation', () => {
  it.each([null, 42, 'filter', [], true])(
    'rejects non-object filter %s before pruning or previewing',
    (filter) => {
      const daemon = new AttestationPrunerDaemon(1_000);
      daemon.recordAttestation({ ...entry });

      for (const run of [() => daemon.prune(filter as never), () => daemon.previewPrune(filter as never)]) {
        expect(run).toThrow(TypeError);
        expect(run).toThrow('filter must be an object');
      }
      // A silently defaulted filter would have pruned this old record.
      expect(daemon.getRecordCount()).toBe(1);
    }
  );

  it.each([
    ['a Date', new Date()],
    ['a Map', new Map()],
    ['a Set', new Set()],
    ['a RegExp', /filter/],
  ])('rejects %s instead of applying default retention rules', (_label, filter) => {
    const daemon = new AttestationPrunerDaemon(1_000);
    daemon.recordAttestation({ ...entry });

    for (const run of [() => daemon.prune(filter as never), () => daemon.previewPrune(filter as never)]) {
      expect(run).toThrow(TypeError);
      expect(run).toThrow('filter must be an object');
    }
    expect(daemon.getRecordCount()).toBe(1);
  });

  it('still accepts omitted and empty filters', () => {
    const daemon = new AttestationPrunerDaemon(86_400_000);
    daemon.recordAttestation({ ...entry, anchoredTimestamp: Date.now() });
    expect(daemon.previewPrune()).toMatchObject({ scannedCount: 1, prunedCount: 0 });
    expect(daemon.previewPrune({})).toMatchObject({ scannedCount: 1, prunedCount: 0 });
  });
});
