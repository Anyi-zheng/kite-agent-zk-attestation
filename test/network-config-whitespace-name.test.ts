import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG } from '../src/types.js';

describe('relay network name whitespace validation', () => {
  it.each([
    ['spaces', '   '],
    ['tab', '\t'],
    ['newline', '\n'],
    ['mixed whitespace', ' \t\r\n '],
    ['non-breaking space', '\u00a0'],
    ['em space', '\u2003'],
  ])('rejects a whitespace-only network name (%s)', (_label, name) => {
    expect(() => new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, name }, () => true))
      .toThrow('Network name must not be empty');
  });
});
