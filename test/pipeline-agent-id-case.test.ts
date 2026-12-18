import { describe, it, expect, vi } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const lower = ('0x' + 'aa'.repeat(32)) as Hex;
const upper = ('0x' + 'AA'.repeat(32)) as Hex;
const proofAt = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

const relayWithSpy = () => {
  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
  return { relay, verify: vi.spyOn(relay, 'verifyAttestationProof') };
};

describe('pipeline agent ID hex case', () => {
  it('treats case variants as the same agent for strict ordering', async () => {
    const { relay, verify } = relayWithSpy();
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(lower, 5n), proofAt(upper, 4n)],
      strictEpochOrdering: true,
    });

    expect(verify).toHaveBeenCalledTimes(1);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0].reason).toContain('Strict ordering violation');
  });

  it('keys per-agent progress by lowercase and merges case variants', async () => {
    const { relay } = relayWithSpy();
    const key = lower.toLowerCase();
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(lower, 1n), proofAt(upper, 2n)],
    });

    expect(summary.acceptedCount).toBe(2);
    expect(Object.keys(summary.perAgentLastAcceptedEpoch)).toEqual([key]);
    expect(summary.perAgentLastAcceptedEpoch[key]).toBe(2n);
  });
});
