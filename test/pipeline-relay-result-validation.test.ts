import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { AgentExecutionProof } from '../src/types.js';

const agentId = `0x${'aa'.repeat(32)}` as Hex;
const digest = `0x${'44'.repeat(32)}` as Hex;

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: `0x${'11'.repeat(32)}` as Hex,
  computationEpoch,
  x402ReceiptHash: `0x${'22'.repeat(32)}` as Hex,
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline relay result validation', () => {
  it('rejects truthy non-boolean valid flags and continues processing', async () => {
    const seen: bigint[] = [];
    const relay = {
      async verifyAttestationProof(proof: AgentExecutionProof) {
        seen.push(proof.computationEpoch);
        if (proof.computationEpoch === 1n) {
          return {
            valid: 'true',
            attestationDigest: digest,
            epoch: proof.computationEpoch,
            agentId: proof.agentId,
          };
        }
        return {
          valid: true,
          attestationDigest: digest,
          epoch: proof.computationEpoch,
          agentId: proof.agentId,
        };
      },
    };

    const summary = await new BatchAttestationPipeline(
      relay as unknown as ConstructorParameters<typeof BatchAttestationPipeline>[0],
    ).processBatch({
      proofs: [proofAt(1n), proofAt(2n)],
    });

    expect(seen).toEqual([1n, 2n]);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([digest]);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 1n,
        reason: 'Relay verification error: relay returned a non-boolean verification result',
      },
    ]);
  });

  it.each([
    ['missing agentId', { valid: true, attestationDigest: digest, epoch: 1n }],
    ['missing digest', { valid: true, agentId, epoch: 1n }],
    ['malformed digest', { valid: true, attestationDigest: '0x1234', agentId, epoch: 1n }],
    ['non-bigint epoch', { valid: true, attestationDigest: digest, agentId, epoch: 1 }],
    ['non-string rejection reason', { valid: false, attestationDigest: digest, agentId, epoch: 1n, rejectionReason: 42 }],
    ['array result', []],
  ])('rejects a relay result with %s as a relay error', async (_label, invalidResult) => {
    const relay = {
      async verifyAttestationProof() {
        return invalidResult;
      },
    };

    const summary = await new BatchAttestationPipeline(
      relay as unknown as { verifyAttestationProof: () => Promise<never> },
    ).processBatch({ proofs: [proofAt(1n)], stopOnFirstRejection: true });

    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([]);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({});
    expect(summary.rejections[0]).toMatchObject({
      agentId,
      epoch: 1n,
    });
    expect(summary.rejections[0]?.reason).toContain('relay returned');
  });

  it('snapshots result fields once before validating them', async () => {
    let validReads = 0;
    const result = {
      get valid() {
        validReads++;
        return validReads === 1 ? true : 'mutated';
      },
      attestationDigest: digest,
      agentId,
      epoch: 1n,
    };
    const relay = {
      async verifyAttestationProof() {
        return result;
      },
    };

    const summary = await new BatchAttestationPipeline(
      relay as unknown as { verifyAttestationProof: () => Promise<never> },
    ).processBatch({ proofs: [proofAt(1n)] });

    expect(validReads).toBe(1);
    expect(summary.acceptedCount).toBe(1);
  });
});
