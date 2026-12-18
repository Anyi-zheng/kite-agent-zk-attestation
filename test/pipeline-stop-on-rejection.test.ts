import { describe, it, expect } from 'vitest';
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

describe('BatchAttestationPipeline stopOnFirstRejection after relay rejection', () => {
  it('stops before later proofs when the relay rejects without strict ordering', async () => {
    let verifierCalls = 0;
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      verifierCalls++;
      return false;
    });
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(1n), proofAt(2n)],
      stopOnFirstRejection: true,
    });

    expect(verifierCalls).toBe(1);
    expect(summary).toMatchObject({
      totalProcessed: 1,
      acceptedCount: 0,
      rejectedCount: 1,
      anchoredDigests: [],
      perAgentLastAcceptedEpoch: {},
    });
    expect(summary.rejections).toEqual([
      {
        agentId: proofAt(1n).agentId,
        epoch: 1n,
        reason: 'Proof verification failed',
      },
    ]);
  });

  it('continues after a relay rejection when stopOnFirstRejection is false', async () => {
    let verifierCalls = 0;
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, proof => {
      verifierCalls++;
      return proof.computationEpoch !== 1n;
    });
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(1n), proofAt(2n)],
    });

    expect(verifierCalls).toBe(2);
    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0].reason).toBe('Proof verification failed');
    expect(summary.anchoredDigests).toEqual([
      relay.computeAttestationDigest(proofAt(2n)),
    ]);
    expect(summary.perAgentLastAcceptedEpoch[proofAt(2n).agentId.toLowerCase()]).toBe(2n);
  });
});
