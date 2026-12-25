import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const doc = readFileSync(new URL('../docs/anchored-record.md', import.meta.url), 'utf8');

describe('anchored record documentation', () => {
  it('names the canonical digest helper and the legacy alias kept for compatibility', () => {
    expect(doc).toContain('`computeAttestationDigest`');
    expect(doc).toContain('`keppetAttestationDigest`');
    expect(doc).toContain('legacy ABI-compatible alias');
    expect(typeof KiteZKAttestationRelay.prototype.computeAttestationDigest).toBe('function');
  });

  it('does not present the misspelled helper as the only digest entry point', () => {
    const legacyOnly = /\(the `keppetAttestationDigest` helper keeps its historical name/;
    expect(doc).not.toMatch(legacyOnly);
  });
});
