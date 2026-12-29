import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proof: AgentExecutionProof = {
  agentId: digest('11'),
  stateHash: digest('22'),
  computationEpoch: 5n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};

describe('KiteZKAttestationRelay requires the literal boolean true', () => {
  it.each([
    ['false', false],
    ['zero', 0],
    ['negative zero', -0],
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['NaN', Number.NaN],
  ])('rejects the falsy non-boolean verifier result %s and keeps its metadata', async (_label, value) => {
    let calls = 0;
    const relay = new KiteZKAttestationRelay(undefined, (() => {
      calls++;
      return value;
    }) as never);

    const result = await relay.verifyAttestationProof(proof);

    expect(calls).toBe(1);
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verification failed');
    expect(result.attestationDigest).toBe(relay.computeAttestationDigest(proof));
    expect(result.agentId).toBe(proof.agentId);
    expect(result.epoch).toBe(proof.computationEpoch);
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });

  it('rejects a falsy value resolved asynchronously without updating the cache', async () => {
    const relay = new KiteZKAttestationRelay(undefined, (async () => null) as never);

    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verification failed');
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBeNull();
  });
});
