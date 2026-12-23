import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(new URL('../docs/attestation-digest.md', import.meta.url), 'utf8');

describe('attestation digest documentation', () => {
  it('names the canonical on-chain digest helper and its legacy alias', () => {
    expect(doc).toContain('`computeAttestationDigest` helper uses the same encoding');
    expect(doc).toContain('`keppetAttestationDigest` remains available for ABI');
    expect(doc).toContain('delegates to the same implementation');
  });

  it('keeps the packed digest description and pinned vector', () => {
    expect(doc).toContain('keccak256(abi.encodePacked(agentId, stateHash, computationEpoch, x402ReceiptHash))');
    expect(doc).toContain('0xffdb07e2297a0fcce686f72f225c5cefe389f9fab25fe9db9b55d978322f0cad');
  });
});
