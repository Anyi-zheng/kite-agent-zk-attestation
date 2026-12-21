import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const relayWithChainId = (chainId: unknown) =>
  new KiteZKAttestationRelay({ ...KITE_TESTNET_CONFIG, chainId } as never, () => true);

describe('KiteZKAttestationRelay chain ID boundary validation', () => {
  it('accepts positive safe integer chain IDs including the safe integer boundary', () => {
    for (const chainId of [1, KITE_MAINNET_CONFIG.chainId, Number.MAX_SAFE_INTEGER]) {
      expect(relayWithChainId(chainId).getNetworkConfig().chainId).toBe(chainId);
    }
  });

  it.each([
    ['an unsafe integer above the safe range', Number.MAX_SAFE_INTEGER + 1],
    ['an unsafe integer below the safe range', Number.MIN_SAFE_INTEGER],
    ['a stringified chain ID', String(KITE_TESTNET_CONFIG.chainId)],
    ['a bigint chain ID', BigInt(KITE_TESTNET_CONFIG.chainId)],
    ['a boolean chain ID', true],
    ['a null chain ID', null],
    ['an undefined chain ID', undefined],
    ['an infinite chain ID', Number.POSITIVE_INFINITY],
  ])('rejects %s at construction', (_label, chainId) => {
    expect(() => relayWithChainId(chainId)).toThrow('positive safe integer');
  });
});
