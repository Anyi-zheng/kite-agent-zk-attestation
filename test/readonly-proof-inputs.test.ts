import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => (`0x${byte.repeat(32)}`) as Hex;
const proofAt = (byte: string, computationEpoch: bigint): AgentExecutionProof => ({
  agentId: digest(byte),
  stateHash: digest('11'),
  computationEpoch,
  x402ReceiptHash: digest('22'),
  zkProof: '0x1234',
});

describe('readonly proof array inputs', () => {
  it('optimizer methods accept readonly proof tuples without casts', () => {
    const optimizer = new SnarkRecursionOptimizer();
    const proofs = [proofAt('aa', 1n), proofAt('bb', 2n)] as const;

    expect(optimizer.evaluateCompression(proofs).originalByteLength).toBe(4);
    expect(optimizer.commitProofs(proofs).proofDigests).toHaveLength(2);
    expect(optimizer.foldProofs(proofs).subProofDigests).toHaveLength(2);
  });

  it('pipeline accepts readonly proof arrays and frozen requests', async () => {
    const proofs = [proofAt('aa', 1n), proofAt('bb', 2n)] as const;
    const request = Object.freeze({ proofs });
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    const summary = await new BatchAttestationPipeline(relay).processBatch(request);

    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({
      [digest('aa')]: 1n,
      [digest('bb')]: 2n,
    });
    expect(proofs).toHaveLength(2);
  });
});
