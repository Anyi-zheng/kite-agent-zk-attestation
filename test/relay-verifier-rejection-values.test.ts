import { describe, expect, it, vi } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => (`0x${byte.repeat(32)}`) as Hex;

const proof: AgentExecutionProof = {
  agentId: digest('aa'),
  stateHash: digest('22'),
  computationEpoch: 5n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};

const nonErrorValues = [
  ['string', 'verifier crashed'],
  ['number', 0],
  ['null', null],
  ['undefined', undefined],
  ['plain object', { reason: 'offline' }],
] as const;

describe('relay fail-closed on non-Error verifier failures', () => {
  it.each(nonErrorValues)('maps a synchronous %s throw to Proof verifier unavailable', async (_label, thrown) => {
    const relay = new KiteZKAttestationRelay(undefined, () => {
      throw thrown;
    });

    const result = await relay.verifyAttestationProof(proof);

    expect(result).toMatchObject({
      valid: false,
      agentId: proof.agentId,
      epoch: proof.computationEpoch,
      attestationDigest: relay.computeAttestationDigest(proof),
      rejectionReason: 'Proof verifier unavailable',
    });
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });

  it.each(nonErrorValues)('maps a rejected promise carrying %s to Proof verifier unavailable', async (_label, thrown) => {
    const verifier = vi.fn(async () => {
      throw thrown;
    });
    const relay = new KiteZKAttestationRelay(undefined, verifier);

    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verifier unavailable');
    expect(result.epoch).toBe(proof.computationEpoch);
    expect(verifier).toHaveBeenCalledTimes(1);
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });

  it('does not consume the epoch after a non-Error rejection', async () => {
    let calls = 0;
    const verifier = vi.fn(() => {
      if (calls++ === 0) throw { retryable: false };
      return true;
    });
    const relay = new KiteZKAttestationRelay(undefined, verifier);

    const rejected = await relay.verifyAttestationProof(proof);
    expect(rejected.valid).toBe(false);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();

    const accepted = await relay.verifyAttestationProof(proof);
    expect(accepted.valid).toBe(true);
    expect(accepted.epoch).toBe(proof.computationEpoch);
    expect(verifier).toHaveBeenCalledTimes(2);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(proof.computationEpoch);
  });

  it('keeps previously accepted agents when another agent hits a non-Error rejection', async () => {
    const stableAgent = digest('bb');
    const relay = new KiteZKAttestationRelay(undefined, (candidate) => {
      if (candidate.agentId === stableAgent) return true;
      throw 'offline';
    });
    const stableProof = { ...proof, agentId: stableAgent };

    expect((await relay.verifyAttestationProof(stableProof)).valid).toBe(true);
    const failing = await relay.verifyAttestationProof(proof);

    expect(failing.valid).toBe(false);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(stableAgent)).toBe(proof.computationEpoch);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });
});
