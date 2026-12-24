import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof, KITE_TESTNET_CONFIG } from '../src/types.js';

const agentA: Hex = `0x${'11'.repeat(32)}`;
const agentB: Hex = `0x${'22'.repeat(32)}`;

function proofFor(agentId: Hex, computationEpoch: bigint): AgentExecutionProof {
  return {
    agentId,
    stateHash: `0x${'33'.repeat(32)}`,
    computationEpoch,
    x402ReceiptHash: `0x${'44'.repeat(32)}`,
    zkProof: '0x1234567890abcdef',
  };
}

describe('KiteZKAttestationRelay per-agent concurrency', () => {
  it('accepts different agents independently when their verifications finish out of order', async () => {
    let releaseA!: () => void;
    const pendingA = new Promise<void>((resolve) => { releaseA = resolve; });
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async (candidate) => {
      if (candidate.agentId === agentA) await pendingA;
      return true;
    });

    const verificationA = relay.verifyAttestationProof(proofFor(agentA, 2n));
    const resultB = await relay.verifyAttestationProof(proofFor(agentB, 7n));

    expect(resultB.valid).toBe(true);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.lastAcceptedEpoch(agentB)).toBe(7n);

    releaseA();
    const resultA = await verificationA;
    expect(resultA.valid).toBe(true);
    expect(relay.knownAgentCount()).toBe(2);
    expect(relay.lastAcceptedEpoch(agentA)).toBe(2n);
    expect(relay.lastAcceptedEpoch(agentB)).toBe(7n);
  });

  it('keeps one agent rejection from affecting another agent pending verification', async () => {
    let releaseB!: () => void;
    const pendingB = new Promise<void>((resolve) => { releaseB = resolve; });
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async (candidate) => {
      if (candidate.agentId === agentA) throw new Error('verifier offline for A');
      await pendingB;
      return true;
    });

    const verificationB = relay.verifyAttestationProof(proofFor(agentB, 3n));
    const resultA = await relay.verifyAttestationProof(proofFor(agentA, 3n));

    expect(resultA.valid).toBe(false);
    expect(resultA.rejectionReason).toBe('Proof verifier unavailable');
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();

    releaseB();
    const resultB = await verificationB;
    expect(resultB.valid).toBe(true);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.lastAcceptedEpoch(agentB)).toBe(3n);
  });
});
