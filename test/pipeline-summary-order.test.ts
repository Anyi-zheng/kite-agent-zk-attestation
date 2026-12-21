import { describe, it, expect } from 'vitest';
import { zeroHash, type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { type AgentExecutionProof, KITE_TESTNET_CONFIG } from '../src/types.js';

const agentA: Hex = `0x${'aa'.repeat(32)}`;
const agentB: Hex = `0x${'bb'.repeat(32)}`;
const rejectHash: Hex = `0x${'ff'.repeat(32)}`;

function proofFor(
  agentId: Hex,
  computationEpoch: bigint,
  stateHash: Hex = `0x${'11'.repeat(32)}`
): AgentExecutionProof {
  return {
    agentId,
    stateHash,
    computationEpoch,
    x402ReceiptHash: `0x${'22'.repeat(32)}`,
    zkProof: '0x1234567890abcdef',
  };
}

describe('BatchAttestationPipeline summary ordering', () => {
  it('keeps accepted digests and rejections in input order for a mixed batch', async () => {
    const relay = new KiteZKAttestationRelay(
      KITE_TESTNET_CONFIG,
      (proof) => proof.stateHash !== rejectHash
    );
    const pipeline = new BatchAttestationPipeline(relay);
    const first = proofFor(agentA, 1n);
    const rejectedByVerifier = proofFor(agentA, 2n, rejectHash);
    const secondAgent = proofFor(agentB, 3n);
    const malformed = { ...proofFor(agentB, 4n), zkProof: undefined } as unknown as AgentExecutionProof;
    const later = proofFor(agentA, 3n);
    const stale = proofFor(agentB, 1n);

    const summary = await pipeline.processBatch({
      proofs: [first, rejectedByVerifier, secondAgent, malformed, later, stale],
    });

    expect(summary.totalProcessed).toBe(6);
    expect(summary.acceptedCount).toBe(3);
    expect(summary.rejectedCount).toBe(3);
    expect(summary.anchoredDigests).toEqual([
      relay.computeAttestationDigest(first),
      relay.computeAttestationDigest(secondAgent),
      relay.computeAttestationDigest(later),
    ]);
    expect(summary.rejections.map(({ agentId, epoch }) => [agentId, epoch])).toEqual([
      [agentA, 2n],
      [zeroHash, 0n],
      [agentB, 1n],
    ]);
    expect(summary.rejections[0].reason).toContain('Proof verification failed');
    expect(summary.rejections[1].reason).toContain('Schema validation failed');
    expect(summary.rejections[2].reason).toContain('Epoch rollback or replay');
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA]: 3n, [agentB]: 3n });
  });

  it('keeps the highest accepted epoch per agent when an accepting relay returns a lower later epoch', async () => {
    const relay = {
      async verifyAttestationProof(proof: AgentExecutionProof) {
        const digest = `0x${proof.computationEpoch.toString(16).padStart(64, '0')}` as Hex;
        return {
          valid: true,
          attestationDigest: digest,
          agentId: proof.agentId,
          epoch: proof.computationEpoch,
        };
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofFor(agentA, 5n), proofFor(agentA, 3n), proofFor(agentB, 2n)],
    });

    expect(summary.acceptedCount).toBe(3);
    expect(summary.anchoredDigests).toEqual([
      `0x${(5n).toString(16).padStart(64, '0')}`,
      `0x${(3n).toString(16).padStart(64, '0')}`,
      `0x${(2n).toString(16).padStart(64, '0')}`,
    ]);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA]: 5n, [agentB]: 2n });
  });
});
