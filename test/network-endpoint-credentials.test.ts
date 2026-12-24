import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG } from '../src/types.js';

type EndpointField = 'rpcUrl' | 'facilitatorUrl';

const make = (field: EndpointField, value: string) =>
  new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, [field]: value }, () => true);

describe('relay endpoint credentials', () => {
  it.each([
    ['rpcUrl', 'https://user@example.com', 'RPC URL'],
    ['rpcUrl', 'https://:secret@example.com', 'RPC URL'],
    ['facilitatorUrl', 'https://user@example.com', 'Facilitator URL'],
    ['facilitatorUrl', 'https://:secret@example.com', 'Facilitator URL'],
  ] as const)('rejects credentials embedded in %s', (field, url, message) => {
    expect(() => make(field, url)).toThrow(message);
  });

  it('accepts credential-free endpoints', () => {
    expect(() => new KiteZKAttestationRelay({
      ...KITE_TESTNET_CONFIG,
      rpcUrl: 'https://rpc.example.com',
      facilitatorUrl: 'https://facilitator.example.com',
    }, () => true)).not.toThrow();
  });
});
