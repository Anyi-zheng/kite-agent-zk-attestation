import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const agentA = `0x${'aa'.repeat(32)}` as const;
const agentB = `0x${'bb'.repeat(32)}` as const;

function proof(agentId: `0x${string}`, computationEpoch: bigint): AgentExecutionProof {
  return {
    agentId,
    stateHash: `0x${'11'.repeat(32)}`,
    computationEpoch,
    x402ReceiptHash: `0x${'22'.repeat(32)}`,
    zkProof: '0x1234',
  };
}

describe('KiteZKAttestationRelay per-agent epoch cache', () => {
  it('forgets only the requested agent while preserving another agent replay protection', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    expect((await relay.verifyAttestationProof(proof(agentA, 5n))).valid).toBe(true);
    expect((await relay.verifyAttestationProof(proof(agentB, 7n))).valid).toBe(true);
    expect(relay.knownAgentCount()).toBe(2);

    expect(relay.forgetAgent(agentA)).toBe(true);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.lastAcceptedEpoch(agentB)).toBe(7n);
    expect(relay.knownAgentCount()).toBe(1);

    // Agent A's replay window is reopened and can restart from a fresh epoch.
    expect((await relay.verifyAttestationProof(proof(agentA, 1n))).valid).toBe(true);

    // Agent B remains anchored at epoch 7: replay and rollback still fail,
    // while a strictly greater epoch is accepted.
    const replayB = await relay.verifyAttestationProof(proof(agentB, 7n));
    expect(replayB.valid).toBe(false);
    expect(replayB.rejectionReason).toContain('Epoch rollback or replay detected');
    const rollbackB = await relay.verifyAttestationProof(proof(agentB, 6n));
    expect(rollbackB.valid).toBe(false);
    expect(rollbackB.rejectionReason).toContain('Epoch rollback or replay detected');
    expect((await relay.verifyAttestationProof(proof(agentB, 8n))).valid).toBe(true);

    expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);
    expect(relay.lastAcceptedEpoch(agentB)).toBe(8n);
    expect(relay.knownAgentCount()).toBe(2);
  });

  it('does not disturb tracked agents when forgetting an untracked agent', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const untracked = `0x${'cc'.repeat(32)}` as const;

    await relay.verifyAttestationProof(proof(agentA, 3n));
    expect(relay.forgetAgent(untracked)).toBe(false);

    expect(relay.lastAcceptedEpoch(agentA)).toBe(3n);
    expect(relay.knownAgentCount()).toBe(1);
    expect((await relay.verifyAttestationProof(proof(agentA, 3n))).valid).toBe(false);
    expect((await relay.verifyAttestationProof(proof(agentA, 4n))).valid).toBe(true);
  });

  it('reports nothing to forget on an empty cache and accepts the first epoch for a new agent', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.forgetAgent(agentA)).toBe(false);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.knownAgentCount()).toBe(0);

    // A never-tracked agent has no replay window, so its first epoch is accepted.
    expect((await relay.verifyAttestationProof(proof(agentA, 1n))).valid).toBe(true);
    expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);
    expect(relay.knownAgentCount()).toBe(1);
  });
});
