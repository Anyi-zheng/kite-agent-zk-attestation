import { describe, it, expect } from 'vitest';
import type { Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;

const proof = (
  agentId: Hex,
  computationEpoch: bigint,
  zkProof: Hex = '0x1234'
): AgentExecutionProof => ({
  agentId,
  stateHash: ('0x' + computationEpoch.toString(16).padStart(64, '0')) as Hex,
  computationEpoch,
  x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
  zkProof,
});

describe('batch anchored digest summary', () => {
  it('lists digests only for accepted proofs in processing order', async () => {
    const relay = new KiteZKAttestationRelay(
      KITE_TESTNET_CONFIG,
      (candidate) => candidate.computationEpoch !== 2n
    );
    const proofs = [proof(agentA, 1n), proof(agentA, 2n), proof(agentB, 1n)];
    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs });

    expect(summary.totalProcessed).toBe(3);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([
      relay.computeAttestationDigest(proofs[0]),
      relay.computeAttestationDigest(proofs[2]),
    ]);
    expect(summary.rejections).toEqual([{
      agentId: proofs[1].agentId,
      epoch: proofs[1].computationEpoch,
      reason: 'Proof verification failed',
    }]);
  });

  it('omits strict-ordering rejections and returns a fresh digest list per batch', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);
    const firstProofs = [proof(agentA, 10n), proof(agentA, 9n)];

    const first = await pipeline.processBatch({ proofs: firstProofs, strictEpochOrdering: true });
    expect(first.anchoredDigests).toEqual([relay.computeAttestationDigest(firstProofs[0])]);
    expect(first.rejections[0].reason).toContain('Strict ordering violation');

    first.anchoredDigests.push(('0x' + '00'.repeat(32)) as Hex);
    const secondProofs = [proof(agentB, 3n)];
    const second = await pipeline.processBatch({ proofs: secondProofs, strictEpochOrdering: true });
    expect(second.anchoredDigests).toEqual([relay.computeAttestationDigest(secondProofs[0])]);
  });
});
