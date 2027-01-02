import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof, AttestationVerificationResult } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;

const proofAt = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: ('0x' + '11'.repeat(32)) as Hex,
  computationEpoch,
  x402ReceiptHash: ('0x' + '22'.repeat(32)) as Hex,
  zkProof: '0x1234',
});

const digestFor = (epoch: bigint): Hex =>
  ('0x' + epoch.toString(16).padStart(64, '0')) as Hex;

// Relay whose accepted result metadata reports an epoch different from the
// submitted proof epoch, e.g. a getter-backed proof read at different times or
// an adapter that normalizes the epoch.
const relayReportingEpoch = (
  reportedEpoch: (proof: AgentExecutionProof) => bigint
): KiteZKAttestationRelay => {
  const calls: bigint[] = [];
  const relay = {
    calls,
    async verifyAttestationProof(proof: AgentExecutionProof): Promise<AttestationVerificationResult> {
      const epoch = reportedEpoch(proof);
      calls.push(proof.computationEpoch);
      return {
        valid: true,
        attestationDigest: digestFor(epoch),
        epoch,
        agentId: proof.agentId,
      };
    },
  };
  return relay as unknown as KiteZKAttestationRelay;
};

const callsOf = (relay: KiteZKAttestationRelay): bigint[] =>
  (relay as unknown as { calls: bigint[] }).calls;

describe('strict ordering epoch watermark', () => {
  it('does not lower the watermark when accepted relay metadata reports a lower epoch', async () => {
    const relay = relayReportingEpoch((proof) =>
      proof.computationEpoch === 6n ? 2n : proof.computationEpoch
    );
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(agentA, 5n), proofAt(agentA, 6n), proofAt(agentA, 4n)],
      strictEpochOrdering: true,
    });

    expect(callsOf(relay)).toEqual([5n, 6n]);
    expect(summary.totalProcessed).toBe(3);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toHaveLength(1);
    expect(summary.rejections[0].agentId.toLowerCase()).toBe(agentA.toLowerCase());
    expect(summary.rejections[0].epoch).toBe(4n);
    expect(summary.rejections[0].reason).toContain('Strict ordering violation');
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA.toLowerCase()]: 5n });
  });

  it('raises the watermark when accepted relay metadata reports a higher epoch', async () => {
    const relay = relayReportingEpoch((proof) => proof.computationEpoch + 10n);
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(agentA, 5n), proofAt(agentA, 7n)],
      strictEpochOrdering: true,
    });

    expect(callsOf(relay)).toEqual([5n]);
    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0].reason).toContain('Strict ordering violation');
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA.toLowerCase()]: 15n });
  });
});
