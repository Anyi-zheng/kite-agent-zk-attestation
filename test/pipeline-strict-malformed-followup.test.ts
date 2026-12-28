import { describe, it, expect } from 'vitest';
import { zeroHash } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentId = ('0x' + 'aa'.repeat(32)) as AgentExecutionProof['agentId'];

const proofAt = (computationEpoch: bigint, zkProof = '0x1234'): AgentExecutionProof => ({
  agentId,
  stateHash: ('0x' + '11'.repeat(32)) as AgentExecutionProof['stateHash'],
  computationEpoch,
  x402ReceiptHash: ('0x' + '22'.repeat(32)) as AgentExecutionProof['x402ReceiptHash'],
  zkProof,
});

describe('strict ordering watermark after a malformed proof', () => {
  it('does not let an earlier malformed proof reject a later schema-valid lower epoch', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(5n, '0x123'), proofAt(4n)],
      strictEpochOrdering: true,
    });

    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId: zeroHash,
        epoch: 0n,
        reason: expect.stringContaining('Schema validation failed'),
      },
    ]);
    expect(summary.anchoredDigests).toEqual([
      relay.computeAttestationDigest(proofAt(4n)),
    ]);
    expect(summary.perAgentLastAcceptedEpoch[agentId.toLowerCase()]).toBe(4n);
    expect(relay.lastAcceptedEpoch(agentId)).toBe(4n);
  });
});
