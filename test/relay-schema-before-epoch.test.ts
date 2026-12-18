import { describe, it, expect, vi } from 'vitest';
import { type Hex, zeroHash } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const agent = digest('aa');
const baseProof: AgentExecutionProof = {
  agentId: agent,
  stateHash: digest('22'),
  computationEpoch: 5n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};
const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({ ...baseProof, computationEpoch });

describe('schema validation precedes epoch checks', () => {
  it('reports a malformed replay as a schema failure instead of an epoch rollback', async () => {
    const verifier = vi.fn(() => true);
    const relay = new KiteZKAttestationRelay(undefined, verifier);
    expect((await relay.verifyAttestationProof(proofAt(5n))).valid).toBe(true);
    expect(verifier).toHaveBeenCalledTimes(1);

    const malformedReplay = { ...proofAt(1n), zkProof: '0x123' };
    const result = await relay.verifyAttestationProof(malformedReplay);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed/);
    expect(result.rejectionReason).toContain('zkProof');
    expect(result.rejectionReason).not.toContain('Epoch rollback');
    expect(result.attestationDigest).toBe(zeroHash);
    expect(result.agentId).toBe(zeroHash);
    expect(result.epoch).toBe(0n);
    expect(verifier).toHaveBeenCalledTimes(1);
    expect(relay.lastAcceptedEpoch(agent)).toBe(5n);
  });

  it('reports a missing field on a lower epoch as a schema failure and keeps the cached epoch', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    await relay.verifyAttestationProof(proofAt(5n));

    const { stateHash: _omitted, ...missingField } = proofAt(1n);
    const result = await relay.verifyAttestationProof(missingField);

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed/);
    expect(result.rejectionReason).toContain('stateHash');
    expect(result.attestationDigest).toBe(zeroHash);
    expect(relay.lastAcceptedEpoch(agent)).toBe(5n);
  });
});
