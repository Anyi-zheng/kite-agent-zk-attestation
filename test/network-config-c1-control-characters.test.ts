import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

type EndpointField = 'rpcUrl' | 'facilitatorUrl';

describe('network endpoint C1 control character validation', () => {
  const make = (override: Partial<typeof KITE_TESTNET_CONFIG>) =>
    new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, ...override }, () => true);

  it.each([
    ['NUL', '\u0000'],
    ['newline', '\n'],
    ['tab', '\t'],
    ['DEL', '\u007F'],
    ['C1 start', '\u0080'],
    ['C1 NEL', '\u0085'],
    ['C1 end', '\u009F'],
  ])('rejects RPC endpoint with %s in path', (_label, character) => {
    expect(() => make({ rpcUrl: `https://rpc-testnet.gokite.ai/${character}` }))
      .toThrow('RPC URL must not contain whitespace or control characters');
  });

  it.each([
    ['C1 start', '\u0080'],
    ['C1 NEL', '\u0085'],
    ['C1 end', '\u009F'],
  ])('rejects facilitator endpoint with %s in path', (_label, character) => {
    expect(() => make({ facilitatorUrl: `https://facilitator-testnet.gokite.ai/${character}` }))
      .toThrow('Facilitator URL must not contain whitespace or control characters');
  });

  it.each([
    ['NUL', '\u0000'],
    ['DEL', '\u007F'],
    ['C1 NEL', '\u0085'],
    ['C1 end', '\u009F'],
  ])('rejects network name containing %s', (_label, character) => {
    expect(() => make({ name: `Kite${character}Testnet` }))
      .toThrow('Network name must not contain control characters');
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
