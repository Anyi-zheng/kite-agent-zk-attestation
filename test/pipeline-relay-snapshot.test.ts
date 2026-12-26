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

const accepted = (proof: AgentExecutionProof) => ({
  valid: true,
  attestationDigest: proof.stateHash,
  epoch: proof.computationEpoch,
  agentId: proof.agentId,
});

describe('BatchAttestationPipeline relay snapshot', () => {
  it('keeps using the relay method validated at construction', async () => {
    let calls = 0;
    const relay = {
      verifyAttestationProof(proof: AgentExecutionProof) {
        calls++;
        return accepted(proof);
      },
    };
    const pipeline = new BatchAttestationPipeline(relay as unknown as KiteZKAttestationRelay);

    relay.verifyAttestationProof = () => {
      throw new Error('mutated relay method must not run');
    };

    const summary = await pipeline.processBatch({ proofs: [proofAt(1n)] });

    expect(calls).toBe(1);
    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(1);
  });

  it('reads a relay accessor once and calls the same method for every proof', async () => {
    let reads = 0;
    let calls = 0;
    const relay = {
      get verifyAttestationProof() {
        reads++;
        if (reads > 1) throw new Error('relay accessor was re-read');
        return (proof: AgentExecutionProof) => {
          calls++;
          return accepted(proof);
        };
      },
    };
    const pipeline = new BatchAttestationPipeline(relay as unknown as KiteZKAttestationRelay);

    const summary = await pipeline.processBatch({ proofs: [proofAt(1n), proofAt(2n)] });

    expect(reads).toBe(1);
    expect(calls).toBe(2);
    expect(summary.acceptedCount).toBe(2);
  });

  it('does not switch verifier implementations when the relay changes mid-batch', async () => {
    let calls = 0;
    let swap: (() => void) | undefined;
    const relay = {
      async verifyAttestationProof(proof: AgentExecutionProof) {
        calls++;
        swap?.();
        swap = undefined;
        return accepted(proof);
      },
    };
    const pipeline = new BatchAttestationPipeline(relay as unknown as KiteZKAttestationRelay);
    swap = () => {
      relay.verifyAttestationProof = async () => {
        throw new Error('mid-batch replacement must not run');
      };
    };

    const summary = await pipeline.processBatch({ proofs: [proofAt(1n), proofAt(2n)] });

    expect(calls).toBe(2);
    expect(summary.acceptedCount).toBe(2);
  });

  it('preserves the relay receiver for stateful relay instances', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({ proofs: [proofAt(1n), proofAt(2n)] });

    expect(summary.acceptedCount).toBe(2);
    expect(relay.lastAcceptedEpoch(proofAt(1n).agentId)).toBe(2n);
  });
});
