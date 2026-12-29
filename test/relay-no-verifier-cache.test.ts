import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const validProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 5n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('relay without a configured verifier', () => {
  it('fails closed with digest metadata and does not track the agent', async () => {
    const relay = new KiteZKAttestationRelay();

    const result = await relay.verifyAttestationProof(validProof);

    expect(result).toEqual({
      valid: false,
      attestationDigest: relay.computeAttestationDigest(validProof),
      epoch: validProof.computationEpoch,
      agentId: validProof.agentId,
      rejectionReason: 'No proof verifier configured',
    });
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(validProof.agentId)).toBeNull();
    expect(relay.getKnownAgents()).toEqual([]);
    expect(relay.forgetAgent(validProof.agentId)).toBe(false);
  });

  it('reports schema failures before the missing verifier check', async () => {
    const relay = new KiteZKAttestationRelay();
    const invalid = { ...validProof, agentId: '0x1234' };

    const result = await relay.verifyAttestationProof(invalid);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed: agentId/);
    expect(relay.knownAgentCount()).toBe(0);
  });
});
