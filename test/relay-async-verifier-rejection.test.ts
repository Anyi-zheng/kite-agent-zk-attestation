import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proofAt = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('relay async verifier rejection', () => {
  it('fails closed when the verifier promise rejects and leaves the epoch unconsumed', async () => {
    let available = false;
    const relay = new KiteZKAttestationRelay(undefined, async () => {
      if (!available) throw new Error('verifier RPC unavailable');
      return true;
    });
    const proof = proofAt(digest('aa'), 5n);

    const rejected = await relay.verifyAttestationProof(proof);
    expect(rejected.valid).toBe(false);
    expect(rejected.rejectionReason).toBe('Proof verifier unavailable');
    expect(rejected.agentId).toBe(proof.agentId);
    expect(rejected.epoch).toBe(proof.computationEpoch);
    expect(rejected.attestationDigest).toBe(relay.computeAttestationDigest(proof));
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();

    available = true;
    const accepted = await relay.verifyAttestationProof(proof);
    expect(accepted.valid).toBe(true);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(5n);
  });

  it('does not disturb already accepted agents when another verifier call rejects', async () => {
    const failingAgent = digest('bb');
    let fail = false;
    const relay = new KiteZKAttestationRelay(undefined, async candidate => {
      if (fail && candidate.agentId === failingAgent) {
        return Promise.reject(new Error('verifier crashed'));
      }
      return true;
    });
    const stable = proofAt(digest('aa'), 7n);
    await relay.verifyAttestationProof(stable);

    fail = true;
    const rejected = await relay.verifyAttestationProof(proofAt(failingAgent, 1n));
    expect(rejected.valid).toBe(false);
    expect(rejected.rejectionReason).toBe('Proof verifier unavailable');
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(stable.agentId)).toBe(7n);
    expect(relay.lastAcceptedEpoch(failingAgent)).toBeNull();
  });
});
