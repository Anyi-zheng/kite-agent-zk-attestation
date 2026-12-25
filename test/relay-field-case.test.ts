import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (pair: string): Hex => ('0x' + pair.repeat(32)) as Hex;
const upperOf = (value: Hex): Hex => ('0x' + value.slice(2).toUpperCase()) as Hex;

const agentId = digest('aa');
const stateHash = digest('22');
const receiptHash = digest('33');

const proof = (overrides: Partial<AgentExecutionProof> = {}): AgentExecutionProof => ({
  agentId,
  stateHash,
  computationEpoch: 1n,
  x402ReceiptHash: receiptHash,
  zkProof: '0x1234',
  ...overrides,
});

describe('relay bytes32 field hex case', () => {
  it('keeps the attestation digest stable across stateHash and receipt casing', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const expected = relay.computeAttestationDigest(proof());

    expect(relay.computeAttestationDigest(proof({ stateHash: upperOf(stateHash) }))).toBe(expected);
    expect(relay.computeAttestationDigest(proof({ x402ReceiptHash: upperOf(receiptHash) }))).toBe(expected);
    expect(relay.computeAttestationDigest(proof({ agentId: upperOf(agentId) }))).toBe(expected);
  });

  it('verifies a proof with uppercase state and receipt fields against the same digest', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const mixedCase = proof({
      stateHash: upperOf(stateHash),
      x402ReceiptHash: upperOf(receiptHash),
    });

    const result = await relay.verifyAttestationProof(mixedCase);

    expect(result.valid).toBe(true);
    expect(result.attestationDigest).toBe(relay.computeAttestationDigest(proof()));
    expect(relay.lastAcceptedEpoch(agentId)).toBe(1n);
  });

  it('accepts a fully uppercase proof and records the same epoch', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const uppercase = proof({
      agentId: upperOf(agentId),
      stateHash: upperOf(stateHash),
      x402ReceiptHash: upperOf(receiptHash),
    });

    const result = await relay.verifyAttestationProof(uppercase);

    expect(result.valid).toBe(true);
    expect(result.attestationDigest).toBe(relay.computeAttestationDigest(proof()));
    expect(relay.lastAcceptedEpoch(agentId)).toBe(1n);
  });
});
