import { describe, it, expect } from 'vitest';
import { BatchAttestationPipeline, type BatchAnchorRequest } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x' + 'aa'.repeat(32),
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
};

describe('BatchAttestationPipeline request snapshot', () => {
  it('validates and processes the same request.proofs value', async () => {
    const pipeline = new BatchAttestationPipeline(
      new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true)
    );
    let reads = 0;
    const request = {
      get proofs(): AgentExecutionProof[] {
        reads += 1;
        // First read passes the array check; a second read would silently empty the batch.
        return reads === 1 ? [proof] : [];
      },
    } as BatchAnchorRequest;

    const result = await pipeline.processBatch(request);

    expect(reads).toBe(1);
    expect(result.totalProcessed).toBe(1);
    expect(result.acceptedCount).toBe(1);
    expect(result.anchoredDigests).toHaveLength(1);
  });
});
