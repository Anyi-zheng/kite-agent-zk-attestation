import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const agent = digest('aa');
const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: agent,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('batch summary isolation', () => {
  it('returns a fresh summary instead of appending to an earlier batch result', async () => {
    const pipeline = new BatchAttestationPipeline(
      new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true)
    );

    const first = await pipeline.processBatch({ proofs: [proofAt(1n)] });
    const second = await pipeline.processBatch({ proofs: [proofAt(2n)] });
    expect(first.anchoredDigests).toHaveLength(1);
    expect(second.anchoredDigests).toHaveLength(1);
    expect(first.perAgentLastAcceptedEpoch[agent.toLowerCase()]).toBe(1n);
    expect(second.perAgentLastAcceptedEpoch[agent.toLowerCase()]).toBe(2n);

    first.anchoredDigests.push(digest('ff'));
    first.rejections.push({ agentId: agent, epoch: 1n, reason: 'synthetic' });
    first.perAgentLastAcceptedEpoch[agent.toLowerCase()] = 99n;

    expect(second.anchoredDigests).toHaveLength(1);
    expect(second.anchoredDigests[0]).not.toBe(digest('ff'));
    expect(second.rejections).toHaveLength(0);
    expect(second.perAgentLastAcceptedEpoch[agent.toLowerCase()]).toBe(2n);
  });

  it('keeps separate pipeline instances independent', async () => {
    const first = new BatchAttestationPipeline(new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true));
    const second = new BatchAttestationPipeline(new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true));

    const firstSummary = await first.processBatch({ proofs: [proofAt(5n)] });
    const secondSummary = await second.processBatch({ proofs: [proofAt(1n)] });

    expect(firstSummary.acceptedCount).toBe(1);
    expect(secondSummary.acceptedCount).toBe(1);
    expect(firstSummary.perAgentLastAcceptedEpoch[agent.toLowerCase()]).toBe(5n);
    expect(secondSummary.perAgentLastAcceptedEpoch[agent.toLowerCase()]).toBe(1n);
    expect(secondSummary.anchoredDigests).not.toEqual(firstSummary.anchoredDigests);
  });
});
