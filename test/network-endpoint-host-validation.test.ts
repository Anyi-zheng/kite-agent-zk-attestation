import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG } from '../src/types.js';

type EndpointField = 'rpcUrl' | 'facilitatorUrl';

const make = (field: EndpointField, value: string) =>
  new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, [field]: value }, () => true);

describe('relay endpoint hostname validation', () => {
  it.each([
    ['rpcUrl', 'https://.', 'RPC URL'],
    ['rpcUrl', 'https://-', 'RPC URL'],
    ['rpcUrl', 'https://.example.com', 'RPC URL'],
    ['rpcUrl', 'https://example..com', 'RPC URL'],
    ['rpcUrl', 'https://-bad.example.com', 'RPC URL'],
    ['rpcUrl', 'https://bad-.example.com', 'RPC URL'],
    ['facilitatorUrl', 'https://.', 'Facilitator URL'],
    ['facilitatorUrl', 'https://exa_mple.com', 'Facilitator URL'],
  ] as const)('rejects malformed hostname in %s: %s', (field, url, message) => {
    expect(() => make(field, url)).toThrow(`${message} must include a valid hostname`);
  });

  it.each([
    ['rpcUrl', 'https://rpc.example.com'],
    ['rpcUrl', 'https://localhost:8545'],
    ['rpcUrl', 'https://127.0.0.1'],
    ['rpcUrl', 'https://[::1]:8545'],
    ['rpcUrl', 'https://rpc.example.com.'],
    ['facilitatorUrl', 'https://facilitator.example.com/path'],
  ] as const)('accepts valid hostname in %s: %s', (field, url) => {
    expect(() => make(field, url)).not.toThrow();
  });

  it('keeps accepting the shipped configurations', () => {
    expect(() => new KiteZKAttestationRelay(KITE_TESTNET_CONFIG)).not.toThrow();
  });
});
