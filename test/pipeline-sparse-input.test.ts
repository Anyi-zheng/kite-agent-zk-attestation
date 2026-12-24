import { describe, expect, it } from 'vitest';
import { zeroHash } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentId = `0x${'aa'.repeat(32)}` as const;
const stateHash = `0x${'11'.repeat(32)}` as const;
const receiptHash = `0x${'22'.repeat(32)}` as const;

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash,
  computationEpoch,
  x402ReceiptHash: receiptHash,
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline sparse proofs', () => {
  it('rejects array holes instead of silently skipping them', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);
    const sparse = new Array<AgentExecutionProof>(3);
    sparse[0] = proofAt(1n);
    sparse[2] = proofAt(2n);

    const result = await pipeline.processBatch({ proofs: sparse });

    expect(result.totalProcessed).toBe(3);
    expect(result.acceptedCount).toBe(2);
    expect(result.rejectedCount).toBe(1);
    expect(result.anchoredDigests).toHaveLength(2);
    expect(result.rejections).toEqual([{
      agentId: zeroHash,
      epoch: 0n,
      reason: expect.stringContaining('Schema validation failed'),
    }]);
    expect(result.perAgentLastAcceptedEpoch[agentId.toLowerCase()]).toBe(2n);
  });

  it('stops on a leading hole when stopOnFirstRejection is enabled', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);
    const sparse = new Array<AgentExecutionProof>(2);
    sparse[1] = proofAt(1n);

    const result = await pipeline.processBatch({
      proofs: sparse,
      stopOnFirstRejection: true,
    });

    expect(result.totalProcessed).toBe(1);
    expect(result.acceptedCount).toBe(0);
    expect(result.rejectedCount).toBe(1);
    expect(result.anchoredDigests).toEqual([]);
    expect(result.perAgentLastAcceptedEpoch).toEqual({});
    expect(relay.knownAgentCount()).toBe(0);
  });
});
