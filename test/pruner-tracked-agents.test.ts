import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon } from '../src/pruner.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;

function digest(byte: string): Hex {
  return ('0x' + byte.repeat(32)) as Hex;
}

describe('AttestationPrunerDaemon.getTrackedAgents', () => {
  it('returns a caller-owned lowercase snapshot that follows pruning', () => {
    const daemon = new AttestationPrunerDaemon();
    const now = Date.now();
    daemon.recordAttestation({
      agentId: ('0x' + 'BB'.repeat(32)) as Hex,
      epoch: 1n,
      anchoredTimestamp: now,
      attestationDigest: digest('01'),
    });
    daemon.recordAttestation({
      agentId: agentA,
      epoch: 1n,
      anchoredTimestamp: now,
      attestationDigest: digest('02'),
    });
    daemon.recordAttestation({
      agentId: agentB,
      epoch: 2n,
      anchoredTimestamp: now,
      attestationDigest: digest('03'),
    });

    const snapshot = daemon.getTrackedAgents();
    expect(snapshot).toEqual([agentA, agentB]);

    snapshot.length = 0;
    expect(daemon.getTrackedAgents()).toEqual([agentA, agentB]);

    const report = daemon.prune({ targetAgentIds: [agentA], retentionEpochThreshold: 2n });
    expect(report.prunedCount).toBe(1);
    expect(daemon.getTrackedAgents()).toEqual([agentB]);
  });
});
