import { describe, it, expect } from 'vitest';
import { encodeAbiParameters, size, zeroHash } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';

describe('KiteZKAttestationRelay schema rejection result', () => {
  const relay = new KiteZKAttestationRelay(undefined, () => true);

  it.each([
    ['null payload', null],
    ['missing fields', { agentId: '0x1234' }],
    ['non-bigint epoch', { agentId: zeroHash, stateHash: zeroHash, computationEpoch: 1, x402ReceiptHash: zeroHash, zkProof: '0x00' }],
  ])('returns bytes32 zero sentinels for %s', async (_label, raw) => {
    const result = await relay.verifyAttestationProof(raw);
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed/);
    expect(result.attestationDigest).toBe(zeroHash);
    expect(result.agentId).toBe(zeroHash);
    expect(size(result.attestationDigest)).toBe(32);
  });

  it('produces results that can be ABI-encoded as bytes32 without throwing', async () => {
    const result = await relay.verifyAttestationProof({});
    expect(() =>
      encodeAbiParameters(
        [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }],
        [result.agentId, result.attestationDigest, result.epoch]
      )
    ).not.toThrow();
  });

  it.each([
    ['zero epoch', 0n],
    ['epoch above uint256', 2n ** 256n],
  ])('returns zero sentinels for %s before calling the verifier', async (_label, computationEpoch) => {
    let verifierCalls = 0;
    const guardedRelay = new KiteZKAttestationRelay(undefined, () => {
      verifierCalls++;
      return true;
    });
    const result = await guardedRelay.verifyAttestationProof({
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch,
      x402ReceiptHash: '0x' + '33'.repeat(32),
      zkProof: '0x1234',
    });

    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toMatch(/^Schema validation failed: computationEpoch/);
    expect(result.attestationDigest).toBe(zeroHash);
    expect(result.agentId).toBe(zeroHash);
    expect(result.epoch).toBe(0n);
    expect(verifierCalls).toBe(0);
    expect(guardedRelay.knownAgentCount()).toBe(0);
  });
});
