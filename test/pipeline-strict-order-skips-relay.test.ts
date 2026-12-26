import { describe, it, expect, vi } from 'vitest';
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

const relayWithSpy = () => {
  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
  return { relay, verify: vi.spyOn(relay, 'verifyAttestationProof') };
};

describe('strict ordering rejects before the relay', () => {
  it('does not send an out-of-order proof to the relay', async () => {
    const { relay, verify } = relayWithSpy();
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(2n), proofAt(1n), proofAt(3n)],
      strictEpochOrdering: true,
    });

    expect(verify.mock.calls.map(([proof]) => (proof as AgentExecutionProof).computationEpoch)).toEqual([2n, 3n]);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0].reason).toContain('Strict ordering violation');
  });

  it('stops before sending later proofs once a strict violation aborts the batch', async () => {
    const { relay, verify } = relayWithSpy();
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(2n), proofAt(1n), proofAt(3n)],
      strictEpochOrdering: true,
      stopOnFirstRejection: true,
    });

    expect(verify).toHaveBeenCalledTimes(1);
    expect((verify.mock.calls[0][0] as AgentExecutionProof).computationEpoch).toBe(2n);
    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
  });
});
