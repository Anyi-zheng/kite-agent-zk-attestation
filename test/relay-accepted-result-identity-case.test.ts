import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

const lowerAgent = digest('aa');
const upperAgent = ('0x' + 'AA'.repeat(32)) as Hex;
const mixedAgent = ('0x' + 'Aa'.repeat(32)) as Hex;

const proof = (agentId: Hex, computationEpoch = 5n): AgentExecutionProof => ({
  agentId,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('accepted attestation result identity', () => {
  it.each([
    ['uppercase', upperAgent],
    ['mixed-case', mixedAgent],
  ])('returns the submitted %s agentId casing in an accepted result', async (_label, agentId) => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const accepted = await relay.verifyAttestationProof(proof(agentId));

    expect(accepted.valid).toBe(true);
    // Callers correlate the result with the proof they submitted, so the accepted
    // identity keeps the original casing instead of being normalized to lowercase.
    expect(accepted.agentId).toBe(agentId);
    expect(accepted.attestationDigest).toBe(relay.computeAttestationDigest(proof(lowerAgent)));
    // The epoch cache remains keyed by the lowercase identity.
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(lowerAgent)).toBe(5n);
  });
});
