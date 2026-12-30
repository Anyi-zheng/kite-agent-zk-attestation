import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';
import type { Hex } from 'viem';

/**
 * Regression suite for runtime type validation of `EpochArchiveEntry.anchoredTimestamp`.
 *
 * `recordAttestation` is typed to accept a `number`, but callers may hand it values
 * deserialized from JSON or untrusted relay payloads (numeric strings, bigints, null, ...).
 * These tests pin down two guarantees:
 *   1. Any non-number `anchoredTimestamp` throws an error mentioning "positive finite number".
 *   2. A rejected entry is never stored, so `getRecordCount()` stays at zero.
 */

const base: EpochArchiveEntry = {
  agentId: ('0x' + '11'.repeat(32)) as Hex,
  epoch: 1n,
  anchoredTimestamp: Date.now(),
  attestationDigest: ('0x' + '22'.repeat(32)) as Hex,
};

describe('AttestationPrunerDaemon.recordAttestation anchoredTimestamp validation', () => {
  it.each([
    ['numeric string', '1700000000000'],
    ['null', null],
    ['boolean', true],
    ['bigint', 1700000000000n],
    ['object', {}],
  ])('rejects non-number anchoredTimestamp %s without storing it', (_label, anchoredTimestamp) => {
    const daemon = new AttestationPrunerDaemon();
    // The cast simulates untyped input arriving at runtime; the guard must still fire.
    expect(() => daemon.recordAttestation({ ...base, anchoredTimestamp: anchoredTimestamp as never }))
      .toThrow('positive finite number');
    // Failed validation must be side-effect free: nothing was recorded.
    expect(daemon.getRecordCount()).toBe(0);
  });

  it('accepts a positive finite fractional timestamp', () => {
    // Only positivity and finiteness are required; sub-millisecond precision is allowed.
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation({ ...base, anchoredTimestamp: 1.5 });
    expect(daemon.getRecordCount()).toBe(1);
  });
});
