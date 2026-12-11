import { describe, it, expect, vi } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: '0x' + 'aa'.repeat(32),
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

describe('BatchAttestationPipeline boolean options', () => {
  it.each([
    ['strictEpochOrdering', 'false'],
    ['strictEpochOrdering', 0],
    ['strictEpochOrdering', null],
    ['stopOnFirstRejection', 'false'],
    ['stopOnFirstRejection', 1],
  ] as const)('rejects non-boolean %s %j before calling the relay', async (field, value) => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const verify = vi.spyOn(relay, 'verifyAttestationProof');
    const request = { proofs: [proof(1n)], [field]: value } as never;

    await expect(new BatchAttestationPipeline(relay).processBatch(request))
      .rejects.toThrow(`${field} must be a boolean when provided`);
    expect(verify).not.toHaveBeenCalled();
  });

  it('still honors explicit boolean policy values', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const result = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proof(10n), proof(11n)],
      strictEpochOrdering: false,
      stopOnFirstRejection: false,
    });

    expect(result.acceptedCount).toBe(2);
    expect(result.rejectedCount).toBe(0);
  });
});
