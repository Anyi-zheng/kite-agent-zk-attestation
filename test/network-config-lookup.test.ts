import { describe, expect, it } from 'vitest';
import {
  getKiteNetworkConfig,
  getKiteNetworkConfigByChainId,
  KITE_MAINNET_CONFIG,
  KITE_TESTNET_CONFIG,
} from '../src/index.js';

describe('shipped network configuration lookup', () => {
  it('returns the exact frozen configs by name', () => {
    expect(getKiteNetworkConfig('testnet')).toBe(KITE_TESTNET_CONFIG);
    expect(getKiteNetworkConfig('mainnet')).toBe(KITE_MAINNET_CONFIG);
  });

  it('returns the exact frozen configs by chain ID', () => {
    expect(getKiteNetworkConfigByChainId(2368)).toBe(KITE_TESTNET_CONFIG);
    expect(getKiteNetworkConfigByChainId(2366)).toBe(KITE_MAINNET_CONFIG);
  });

  it('rejects unknown network names instead of falling back to testnet', () => {
    expect(() => getKiteNetworkConfig('devnet' as never)).toThrow(RangeError);
    expect(() => getKiteNetworkConfig('' as never)).toThrow(/Unknown Kite network/);
  });

  it.each([0, -1, 2367, 2368.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects unsupported chain ID %s',
    (chainId) => {
      expect(() => getKiteNetworkConfigByChainId(chainId)).toThrow(RangeError);
    }
  );
});
