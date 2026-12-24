import { describe, it, expect } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const pipeline = new BatchAttestationPipeline(new KiteZKAttestationRelay());

describe('BatchAttestationPipeline request validation', () => {
  it.each([null, undefined, [], 'request', 42, true])(
    'rejects a non-object request %s with a TypeError',
    async (request) => {
      await expect(pipeline.processBatch(request as never))
        .rejects.toThrow('request.proofs must be an array of attestation proofs');
    }
  );
});
