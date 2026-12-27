import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import { AttestationPrunerDaemon } from '../src/pruner.js';

const doc = readFileSync(new URL('../docs/archive-retention.md', import.meta.url), 'utf8');
const agent = ('0x' + '11'.repeat(32)) as Hex;
const digest = ('0x' + '22'.repeat(32)) as Hex;
const MAX_UINT256 = 2n ** 256n - 1n;

describe('archive retention validation documentation', () => {
  it('documents whole-byte record identifiers and the uint256 threshold bound', () => {
    expect(doc).toContain('non-empty whole-byte');
    expect(doc).toContain('`retentionEpochThreshold` must be a non-negative bigint no greater than');
    expect(doc).toContain('`2^256 - 1`');
  });

  it('rejects empty, odd-length, and non-hex record identifiers without storing records', () => {
    const daemon = new AttestationPrunerDaemon();
    for (const bad of ['0x', '0x1', '0x123', '0xabc', '0xzz']) {
      expect(() => daemon.recordAttestation({
        agentId: agent,
        epoch: 1n,
        anchoredTimestamp: Date.now(),
        attestationDigest: bad as Hex,
      })).toThrow('attestationDigest must be a hex string');
      expect(() => daemon.recordAttestation({
        agentId: bad as Hex,
        epoch: 1n,
        anchoredTimestamp: Date.now(),
        attestationDigest: digest,
      })).toThrow('agentId must be a hex string');
    }
    expect(daemon.getRecordCount()).toBe(0);
  });

  it('accepts the documented threshold maximum and rejects larger values', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation({
      agentId: agent,
      epoch: MAX_UINT256,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    });

    expect(daemon.previewPrune({ retentionEpochThreshold: MAX_UINT256 }).prunedCount).toBe(0);
    expect(() => daemon.previewPrune({ retentionEpochThreshold: MAX_UINT256 + 1n }))
      .toThrow('retentionEpochThreshold must be a non-negative bigint up to 2^256 - 1');
    expect(daemon.getRecordCount()).toBe(1);
  });
});
