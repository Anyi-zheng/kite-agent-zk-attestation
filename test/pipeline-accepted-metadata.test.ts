import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + '11'.repeat(32)) as Hex;
const agentB = ('0x' + '22'.repeat(32)) as Hex;
const stateHash = ('0x' + '33'.repeat(32)) as Hex;
const receiptHash = ('0x' + '44'.repeat(32)) as Hex;
const zkProof = '0x1234' as Hex;

describe('BatchAttestationPipeline accepted proof metadata', () => {
  it('uses the verified relay result instead of re-reading caller proof getters', async () => {
    let changed = false;
    const proof: AgentExecutionProof = {
      get agentId() { return changed ? agentB : agentA; },
      stateHash,
      get computationEpoch() { return changed ? 9n : 1n; },
      x402ReceiptHash: receiptHash,
      zkProof,
    };
    // Local verifier fixture: it mutates the caller object after schema validation
    // so any later raw reads would report a different agent and epoch.
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      changed = true;
      return true;
    });

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs: [proof] });

    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(0);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA.toLowerCase()]: 1n });
    expect(summary.anchoredDigests).toEqual([
      relay.computeAttestationDigest({
        agentId: agentA,
        stateHash,
        computationEpoch: 1n,
        x402ReceiptHash: receiptHash,
        zkProof,
      }),
    ]);
  });
});
