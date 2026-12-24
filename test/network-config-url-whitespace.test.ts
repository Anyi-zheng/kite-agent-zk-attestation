import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

describe('network endpoint URL whitespace validation', () => {
  const make = (override: Partial<typeof KITE_TESTNET_CONFIG>) =>
    new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, ...override }, () => true);

  it.each([
    ' https://rpc-testnet.gokite.ai',
    'https://rpc-testnet.gokite.ai ',
    'https://rpc-testnet.gokite.ai\n',
    'https://rpc-testnet.gokite.ai/\tpath',
    'https://rpc-testnet.gokite.ai/\u0000',
    'https://rpc-testnet.gokite.ai/a b',
  ])('rejects RPC endpoint with whitespace or control characters: %j', (rpcUrl) => {
    expect(() => make({ rpcUrl })).toThrow('RPC URL must not contain whitespace or control characters');
  });

  it.each([
    'https://user:secret@facilitator.gokite.ai ',
    '\thttps://facilitator.gokite.ai',
    'https://facilitator.gokite.ai/\npath',
  ])('rejects facilitator endpoint with whitespace or control characters: %j', (facilitatorUrl) => {
    expect(() => make({ facilitatorUrl }))
      .toThrow('Facilitator URL must not contain whitespace or control characters');
  });

  it('keeps accepting clean and percent-encoded endpoint URLs', () => {
    expect(() => new KiteZKAttestationRelay(KITE_TESTNET_CONFIG)).not.toThrow();
    expect(() => new KiteZKAttestationRelay(KITE_MAINNET_CONFIG)).not.toThrow();
    expect(() => make({
      rpcUrl: 'https://rpc-testnet.gokite.ai/v1/path%20segment',
      facilitatorUrl: 'https://facilitator-testnet.gokite.ai/x402?network=kite',
    })).not.toThrow();
  });
});
