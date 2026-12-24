import { describe, it, expect } from 'vitest';
import { zeroHash } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const proof = (agentId: string, computationEpoch: bigint): AgentExecutionProof => ({
  agentId: agentId as AgentExecutionProof['agentId'],
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

describe('strict in-batch ordering and malformed proofs', () => {
  it('does not let a schema-invalid proof establish the epoch baseline', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const result = await new BatchAttestationPipeline(relay).processBatch({
      // Both proofs are schema-invalid because agentId is not 32-byte hex.
      proofs: [proof('not-hex', 2n), proof('not-hex', 1n)],
      strictEpochOrdering: true,
    });

    expect(result.totalProcessed).toBe(2);
    expect(result.rejectedCount).toBe(2);
    for (const rejection of result.rejections) {
      expect(rejection.reason).toContain('Schema validation failed');
      expect(rejection.reason).not.toContain('Strict ordering violation');
      // Rejections keep the documented bytes32 sentinel instead of echoing a non-Hex id.
      expect(rejection.agentId).toBe(zeroHash);
    }
  });

  it('still keeps schema-valid proofs rejected by the verifier in the sequence', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => false);
    const agentId = '0x' + 'aa'.repeat(32);
    const result = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proof(agentId, 2n), proof(agentId, 1n)],
      strictEpochOrdering: true,
    });

    expect(result.rejections[0].reason).toContain('Proof verification failed');
    expect(result.rejections[1].reason).toContain('Strict ordering violation');
  });
});
