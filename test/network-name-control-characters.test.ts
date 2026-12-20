import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

describe('network name control character validation', () => {
  const make = (name: string) =>
    new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, name }, () => true);

  it.each([
    ['NUL', 'Kite\u0000Testnet'],
    ['newline', 'Kite\nTestnet'],
    ['tab', 'Kite\tTestnet'],
    ['DEL', 'Kite\u007FTestnet'],
    ['C1 control', 'Kite\u0085Testnet'],
  ])('rejects a name containing a %s character', (_label, name) => {
    expect(() => make(name)).toThrow('Network name must not contain control characters');
  });

  it('keeps accepting clean names and the shipped network configs', () => {
    expect(make('Kite Testnet (custom)')).toBeInstanceOf(KiteZKAttestationRelay);
    expect(() => new KiteZKAttestationRelay(KITE_TESTNET_CONFIG)).not.toThrow();
    expect(() => new KiteZKAttestationRelay(KITE_MAINNET_CONFIG)).not.toThrow();
  });
});
