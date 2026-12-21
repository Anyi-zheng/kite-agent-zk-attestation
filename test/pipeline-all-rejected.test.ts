import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proofAt = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: digest('11'),
  computationEpoch,
  x402ReceiptHash: digest('22'),
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline fully rejected batches', () => {
  it('reports no accepted digests or epochs when every proof fails verification', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => false);
    const proofs = [proofAt(digest('aa'), 1n), proofAt(digest('bb'), 2n)];

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs });

    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(2);
    expect(summary.anchoredDigests).toEqual([]);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({});
    expect(summary.rejections).toEqual(proofs.map(proof => ({
      agentId: proof.agentId,
      epoch: proof.computationEpoch,
      reason: 'Proof verification failed',
    })));
    expect(relay.knownAgentCount()).toBe(0);
  });

  it('stops at the first rejected proof when stopOnFirstRejection is enabled', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => false);
    const proofs = [proofAt(digest('aa'), 1n), proofAt(digest('aa'), 2n), proofAt(digest('bb'), 3n)];

    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs,
      stopOnFirstRejection: true,
    });

    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([]);
    expect(summary.rejections[0]).toEqual({
      agentId: proofs[0].agentId,
      epoch: 1n,
      reason: 'Proof verification failed',
    });
  });
});
