import { describe, it, expect } from 'vitest';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';

describe('BatchAttestationPipeline construction', () => {
  it('rejects a missing or malformed relay up front', () => {
    for (const bad of [undefined, null, {}, 'relay', { verifyAttestationProof: 1 }]) {
      expect(() => new BatchAttestationPipeline(bad as never)).toThrow(TypeError);
    }
  });

  it('accepts a real relay', () => {
    expect(() => new BatchAttestationPipeline(new KiteZKAttestationRelay())).not.toThrow();
  });

  it('rejects arrays and primitives that lack verifyAttestationProof', () => {
    for (const bad of [[], () => {}, 0, false, Symbol('relay')]) {
      expect(() => new BatchAttestationPipeline(bad as never)).toThrow(TypeError);
    }
  });

  it('reads verifyAttestationProof once during construction', () => {
    let reads = 0;
    const relay = {
      get verifyAttestationProof() {
        reads++;
        return async () => ({
          valid: false,
          attestationDigest: '0x' + '00'.repeat(32),
          epoch: 0n,
          agentId: '0x' + '00'.repeat(32),
        });
      },
    };
    expect(() => new BatchAttestationPipeline(relay as never)).not.toThrow();
    expect(reads).toBe(1);
  });
});
