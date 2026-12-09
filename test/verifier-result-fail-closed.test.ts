import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 5n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('relay verifier result is fail-closed', () => {
  it.each([
    ['number 1', 1],
    ['string "true"', 'true'],
    ['plain object', {}],
    ['array', []],
    ['bigint 1n', 1n],
  ])('rejects a truthy non-boolean result (%s)', async (_label, value) => {
    const relay = new KiteZKAttestationRelay(undefined, (() => value) as never);
    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verification failed');
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });

  it('rejects a truthy non-boolean resolved by an asynchronous verifier', async () => {
    const relay = new KiteZKAttestationRelay(undefined, (async () => 1) as never);
    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verification failed');
    expect(relay.knownAgentCount()).toBe(0);
  });

  it('accepts the literal boolean true and records the epoch', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(true);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(proof.computationEpoch);
  });
});
