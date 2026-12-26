import { describe, it, expect } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: `0x${'aa'.repeat(32)}`,
  stateHash: `0x${'11'.repeat(32)}`,
  computationEpoch,
  x402ReceiptHash: `0x${'22'.repeat(32)}`,
  zkProof: '0x1234',
});

const pipeline = () => new BatchAttestationPipeline(
  new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true)
);

describe('pipeline caller-input immutability', () => {
  it('accepts a frozen request and frozen proofs without mutation', async () => {
    const proof = proofAt(1n);
    const request = Object.freeze({ proofs: Object.freeze([Object.freeze(proof)]) });
    const before = { ...proof };

    const summary = await pipeline().processBatch(request as unknown as { proofs: AgentExecutionProof[] });

    expect(summary.acceptedCount).toBe(1);
    expect(request.proofs[0]).toBe(proof);
    expect(proof).toEqual(before);
    expect(Object.keys(proof).sort()).toEqual(Object.keys(before).sort());
  });

  it('does not attach batch metadata to caller proof objects', async () => {
    const proof = proofAt(2n);
    const keys = Object.keys(proof).sort();

    await pipeline().processBatch({ proofs: [proof] });

    expect(Object.keys(proof).sort()).toEqual(keys);
    expect(proof).toEqual(proofAt(2n));
  });
});
