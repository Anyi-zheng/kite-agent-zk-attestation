import { describe, expect, it } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + 'aa'.repeat(32),
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline request proofs snapshot', () => {
  it('reads request.proofs once and processes that array even if the getter changes later', async () => {
    const submitted = [proofAt(1n), proofAt(2n)];
    const replacement = [proofAt(3n)];
    const verified: bigint[] = [];
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => {
      verified.push(proof.computationEpoch);
      return true;
    });
    let reads = 0;
    const request = {
      get proofs() {
        reads++;
        return reads === 1 ? submitted : replacement;
      },
    };

    const summary = await new BatchAttestationPipeline(relay).processBatch(
      request as unknown as { proofs: readonly AgentExecutionProof[] }
    );

    expect(reads).toBe(1);
    expect(verified).toEqual([1n, 2n]);
    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.anchoredDigests).toHaveLength(2);
    expect(summary.perAgentLastAcceptedEpoch[proofAt(1n).agentId.toLowerCase()]).toBe(2n);
  });
});
