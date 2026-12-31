import { describe, it, expect } from 'vitest';
import { zeroHash } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof } from '../src/types.js';

const validProof = (epoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + 'aa'.repeat(32),
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch: epoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

function relayFor(accepted: AgentExecutionProof): KiteZKAttestationRelay {
  return {
    async verifyAttestationProof(rawProof: unknown) {
      if (rawProof === accepted) {
        return {
          valid: true,
          attestationDigest: '0x' + '33'.repeat(32),
          epoch: accepted.computationEpoch,
          agentId: accepted.agentId,
        };
      }
      return {
        valid: false,
        attestationDigest: zeroHash,
        epoch: 0n,
        agentId: zeroHash,
        rejectionReason: 'Schema validation failed: proof fields could not be read',
      };
    },
  } as unknown as KiteZKAttestationRelay;
}

describe('strict ordering with unreadable proofs', () => {
  it('rejects a proof with a throwing accessor instead of aborting the batch', async () => {
    const accepted = validProof(1n);
    const unreadable = {
      get agentId(): `0x${string}` {
        throw new Error('unreadable agentId');
      },
    } as unknown as AgentExecutionProof;

    const result = await new BatchAttestationPipeline(relayFor(accepted)).processBatch({
      proofs: [unreadable, accepted],
      strictEpochOrdering: true,
    });

    expect(result.totalProcessed).toBe(2);
    expect(result.acceptedCount).toBe(1);
    expect(result.rejectedCount).toBe(1);
    expect(result.rejections[0].agentId).toBe(zeroHash);
    expect(result.rejections[0].epoch).toBe(0n);
    expect(result.rejections[0].reason).toContain('Schema validation failed');
  });

  it('rejects a revoked proxy without letting it establish an epoch baseline', async () => {
    const accepted = validProof(1n);
    const { proxy, revoke } = Proxy.revocable(validProof(5n), {});
    revoke();

    const result = await new BatchAttestationPipeline(relayFor(accepted)).processBatch({
      proofs: [proxy, accepted],
      strictEpochOrdering: true,
    });

    expect(result.totalProcessed).toBe(2);
    expect(result.acceptedCount).toBe(1);
    expect(result.rejectedCount).toBe(1);
    expect(result.rejections[0].agentId).toBe(zeroHash);
    expect(result.rejections[0].epoch).toBe(0n);
    expect(result.rejections[0].reason).toContain('Schema validation failed');
  });
});
