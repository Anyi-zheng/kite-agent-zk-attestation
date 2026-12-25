import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + 'aa'.repeat(32),
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline proof array snapshot', () => {
  it('processes indexed elements instead of a caller-overridden array iterator', async () => {
    const proofs = [proofAt(1n)];
    Object.defineProperty(proofs, Symbol.iterator, {
      value: function* () {
        yield proofAt(99n);
        yield proofAt(100n);
      },
    });
    const verified: bigint[] = [];
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => {
      verified.push(proof.computationEpoch);
      return true;
    });

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs });

    expect(verified).toEqual([1n]);
    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(0);
  });
});
