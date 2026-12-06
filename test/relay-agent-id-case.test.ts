import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proof = (agentId: Hex, computationEpoch = 5n): AgentExecutionProof => ({
  agentId,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

const lowerAgent = digest('aa');
const upperAgent = ('0x' + 'AA'.repeat(32)) as Hex;

describe('relay agent ID hex case', () => {
  it('computes the same digest regardless of hex case', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    expect(relay.computeAttestationDigest(proof(upperAgent)))
      .toBe(relay.computeAttestationDigest(proof(lowerAgent)));
  });

  it('rejects a replay that only changes the agent ID hex case', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const accepted = await relay.verifyAttestationProof(proof(lowerAgent));
    expect(accepted.valid).toBe(true);

    const replay = await relay.verifyAttestationProof(proof(upperAgent));
    expect(replay.valid).toBe(false);
    expect(replay.rejectionReason).toContain('Epoch rollback or replay');
    expect(replay.attestationDigest).toBe(accepted.attestationDigest);
    expect(relay.knownAgentCount()).toBe(1);
  });

  it('looks up and forgets an agent using either hex case', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    await relay.verifyAttestationProof(proof(lowerAgent));

    expect(relay.lastAcceptedEpoch(upperAgent)).toBe(5n);
    expect(relay.forgetAgent(upperAgent)).toBe(true);
    expect(relay.knownAgentCount()).toBe(0);
    expect((await relay.verifyAttestationProof(proof(upperAgent))).valid).toBe(true);
  });

  it('keeps one cache entry when epochs arrive in different hex cases', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    expect((await relay.verifyAttestationProof(proof(lowerAgent, 1n))).valid).toBe(true);
    expect((await relay.verifyAttestationProof(proof(upperAgent, 2n))).valid).toBe(true);

    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(lowerAgent)).toBe(2n);
    expect(relay.lastAcceptedEpoch(upperAgent)).toBe(2n);
  });
});
