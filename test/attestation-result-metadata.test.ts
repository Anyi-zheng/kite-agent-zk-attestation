import { describe, it, expect } from 'vitest';
import { type Hex, zeroHash } from 'viem';
import { KiteZKAttestationRelay, type AttestationProofVerifier } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const agent = digest('aa');
const proofAt = (computationEpoch = 5n): AgentExecutionProof => ({
  agentId: agent,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

const expectComputedMetadata = (
  relay: KiteZKAttestationRelay,
  result: Awaited<ReturnType<KiteZKAttestationRelay['verifyAttestationProof']>>,
  epoch = 5n
) => {
  expect(result.valid).toBe(false);
  expect(result.attestationDigest).toBe(relay.computeAttestationDigest(proofAt(epoch)));
  expect(result.epoch).toBe(epoch);
  expect(result.agentId).toBe(agent);
};

describe('rejection result metadata', () => {
  it('keeps the digest and identity of a replayed epoch', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    await relay.verifyAttestationProof(proofAt(5n));

    const replay = await relay.verifyAttestationProof(proofAt(4n));
    expect(replay.valid).toBe(false);
    expect(replay.rejectionReason).toContain('Epoch rollback or replay');
    expect(replay.attestationDigest).toBe(relay.computeAttestationDigest(proofAt(4n)));
    expect(replay.epoch).toBe(4n);
    expect(replay.agentId).toBe(agent);
    expect(relay.knownAgentCount()).toBe(1);
  });

  it.each<[string, AttestationProofVerifier]>([
    ['returns false', () => false],
    ['throws', () => { throw new Error('verifier offline'); }],
  ])('keeps the digest and identity when the verifier %s', async (_label, verifier) => {
    const relay = new KiteZKAttestationRelay(undefined, verifier);
    const rejected = await relay.verifyAttestationProof(proofAt());
    expectComputedMetadata(relay, rejected);
    expect(relay.knownAgentCount()).toBe(0);
  });

  it.each([
    ['number 1', 1],
    ['string "true"', 'true'],
    ['plain object', {}],
  ])('keeps the digest and identity when the verifier returns truthy %s', async (_label, value) => {
    const relay = new KiteZKAttestationRelay(undefined, (() => value) as never);
    const rejected = await relay.verifyAttestationProof(proofAt());
    expectComputedMetadata(relay, rejected);
    expect(rejected.rejectionReason).toBe('Proof verification failed');
    expect(relay.knownAgentCount()).toBe(0);
  });

  it('keeps the digest and identity when no verifier is configured', async () => {
    const relay = new KiteZKAttestationRelay();
    const rejected = await relay.verifyAttestationProof(proofAt());
    expectComputedMetadata(relay, rejected);
    expect(rejected.rejectionReason).toContain('No proof verifier');
  });

  it('uses zero sentinels only when the schema rejects the proof', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const bad = { ...proofAt(), agentId: '0x1234' } as unknown as AgentExecutionProof;

    const result = await relay.verifyAttestationProof(bad);
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed/);
    expect(result.attestationDigest).toBe(zeroHash);
    expect(result.agentId).toBe(zeroHash);
    expect(result.epoch).toBe(0n);
  });
});
