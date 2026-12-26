import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import {
  AttestationPrunerDaemon,
  type EpochArchiveEntry,
  type PruningFilter,
} from '../src/pruner.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;
const digest = ('0x' + 'cc'.repeat(32)) as Hex;

const entry = (agentId: Hex): EpochArchiveEntry => ({
  agentId,
  epoch: 1n,
  anchoredTimestamp: Date.now(),
  attestationDigest: digest,
});

function seededDaemon(): AttestationPrunerDaemon {
  const daemon = new AttestationPrunerDaemon();
  daemon.recordAttestation(entry(agentA));
  daemon.recordAttestation(entry(agentB));
  return daemon;
}

describe('AttestationPrunerDaemon sparse targetAgentIds validation', () => {
  it.each([
    ['only holes', new Array(1)],
    ['a hole between valid identifiers', [agentA, , agentB]],
  ])('rejects %s before pruning or previewing', (_label, targetAgentIds) => {
    const daemon = seededDaemon();
    const filter = { targetAgentIds } as unknown as PruningFilter;

    for (const run of [() => daemon.prune(filter), () => daemon.previewPrune(filter)]) {
      expect(run).toThrow('targetAgentIds entries must be hex strings');
    }
    expect(daemon.getRecordCount()).toBe(2);
  });
});
