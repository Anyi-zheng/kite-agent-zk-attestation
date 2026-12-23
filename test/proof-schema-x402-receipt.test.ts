import { describe, expect, it } from 'vitest';
import { encodePacked, keccak256, zeroHash, type Hex } from 'viem';
import { AgentExecutionProofSchema, type AgentExecutionProof } from '../src/types.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

const zeroReceiptProof: AgentExecutionProof = {
  agentId: digest('11'),
  stateHash: digest('22'),
  computationEpoch: 7n,
  x402ReceiptHash: zeroHash,
  zkProof: '0x1234',
};

describe('AgentExecutionProofSchema zero x402ReceiptHash boundary', () => {
  it('accepts a zero receipt hash while still rejecting the reserved agentId and stateHash sentinels', () => {
    const parsed = AgentExecutionProofSchema.safeParse(zeroReceiptProof);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.x402ReceiptHash).toBe(zeroHash);
    }

    expect(AgentExecutionProofSchema.safeParse({ ...zeroReceiptProof, agentId: zeroHash }).success).toBe(false);
    expect(AgentExecutionProofSchema.safeParse({ ...zeroReceiptProof, stateHash: zeroHash }).success).toBe(false);
  });

  it('keeps zero and non-zero receipt hashes distinct in the attestation digest', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const packed = (proof: AgentExecutionProof) =>
      keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [proof.agentId, proof.stateHash, proof.computationEpoch, proof.x402ReceiptHash]
      ));

    expect(relay.computeAttestationDigest(zeroReceiptProof)).toBe(packed(zeroReceiptProof));
    expect(relay.computeAttestationDigest(zeroReceiptProof))
      .not.toBe(relay.computeAttestationDigest({ ...zeroReceiptProof, x402ReceiptHash: digest('33') }));
  });

  it('verifies a zero-receipt proof and forwards the zero fourth public input to the verifier', async () => {
    let seenInputs: readonly [Hex, Hex, Hex, Hex] | undefined;
    const relay = new KiteZKAttestationRelay(undefined, (_proof, inputs) => {
      seenInputs = inputs;
      return true;
    });

    const result = await relay.verifyAttestationProof(zeroReceiptProof);

    expect(result.valid).toBe(true);
    expect(result.attestationDigest).toBe(
      keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [zeroReceiptProof.agentId, zeroReceiptProof.stateHash, zeroReceiptProof.computationEpoch, zeroHash]
      ))
    );
    expect(seenInputs?.[3]).toBe(zeroHash);
    expect(relay.lastAcceptedEpoch(zeroReceiptProof.agentId)).toBe(7n);
  });
});
