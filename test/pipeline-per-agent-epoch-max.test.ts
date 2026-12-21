import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;

const proofAt = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: ('0x' + '11'.repeat(32)) as Hex,
  computationEpoch,
  x402ReceiptHash: ('0x' + '22'.repeat(32)) as Hex,
  zkProof: '0x1234',
});

const digestFor = (proof: AgentExecutionProof): Hex =>
  ('0x' + proof.computationEpoch.toString(16).padStart(64, '0')) as Hex;

// Local relay fixture: accepts every proof so the pipeline's own epoch accounting is isolated
// from the relay's replay cache. It is not a proof verifier.
const acceptingRelay = {
  async verifyAttestationProof(proof: AgentExecutionProof) {
    return {
      valid: true,
      attestationDigest: digestFor(proof),
      epoch: proof.computationEpoch,
      agentId: proof.agentId,
    };
  },
} as unknown as KiteZKAttestationRelay;

describe('BatchAttestationPipeline per-agent accepted epoch', () => {
  it('keeps the highest accepted epoch when a later accepted proof has a lower epoch', async () => {
    const pipeline = new BatchAttestationPipeline(acceptingRelay);
    const proofs = [
      proofAt(agentA, 5n),
      proofAt(agentA, 3n),
      proofAt(agentB, 2n),
      proofAt(agentA, 7n),
    ];

    const summary = await pipeline.processBatch({ proofs });

    expect(summary.totalProcessed).toBe(4);
    expect(summary.acceptedCount).toBe(4);
    expect(summary.rejectedCount).toBe(0);
    expect(summary.anchoredDigests).toEqual(proofs.map(digestFor));
    expect(summary.perAgentLastAcceptedEpoch).toEqual({
      [agentA.toLowerCase()]: 7n,
      [agentB.toLowerCase()]: 2n,
    });
  });

  it('does not regress the recorded epoch when the batch ends on a lower accepted epoch', async () => {
    const pipeline = new BatchAttestationPipeline(acceptingRelay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(agentA, 9n), proofAt(agentA, 4n)],
    });

    expect(summary.acceptedCount).toBe(2);
    expect(summary.perAgentLastAcceptedEpoch[agentA.toLowerCase()]).toBe(9n);
  });
});
