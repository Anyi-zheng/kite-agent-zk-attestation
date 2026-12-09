import { describe, it, expect } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

describe('BatchAttestationPipeline empty batch', () => {
  it('returns an empty summary without calling the relay', async () => {
    let calls = 0;
    const relay = new KiteZKAttestationRelay(undefined, () => { calls++; return true; });
    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs: [] });

    expect(summary).toEqual({
      totalProcessed: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      anchoredDigests: [],
      rejections: [],
      perAgentLastAcceptedEpoch: {},
    });
    expect(calls).toBe(0);
  });

  it('stays empty with strict ordering and stop-on-first-rejection enabled', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [],
      strictEpochOrdering: true,
      stopOnFirstRejection: true,
    });

    expect(summary.totalProcessed).toBe(0);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(0);
    expect(summary.anchoredDigests).toEqual([]);
  });
});
