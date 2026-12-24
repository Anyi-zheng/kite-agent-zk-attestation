import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = (`0x${'aa'.repeat(32)}`) as Hex;
const agentB = (`0x${'bb'.repeat(32)}`) as Hex;

const proof = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: `0x${'11'.repeat(32)}`,
  computationEpoch,
  x402ReceiptHash: `0x${'22'.repeat(32)}`,
  zkProof: '0x1234',
});

describe('strict ordering per agent', () => {
  it('tracks each agent epoch sequence independently within a batch', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      // Agent B starts at a low epoch after agent A has already advanced.
      proofs: [proof(agentA, 10n), proof(agentB, 1n), proof(agentA, 11n), proof(agentB, 2n)],
      strictEpochOrdering: true,
    });

    expect(summary.totalProcessed).toBe(4);
    expect(summary.acceptedCount).toBe(4);
    expect(summary.rejectedCount).toBe(0);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({
      [agentA.toLowerCase()]: 11n,
      [agentB.toLowerCase()]: 2n,
    });
  });
});
