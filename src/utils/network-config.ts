import {
  KITE_MAINNET_CONFIG,
  KITE_TESTNET_CONFIG,
  type KiteNetworkConfig,
} from '../types.js';

export type KiteNetworkName = 'testnet' | 'mainnet';

/**
 * Returns the frozen shipped configuration for a named Kite network.
 * Unknown names fail loudly instead of silently falling back to testnet.
 */
export function getKiteNetworkConfig(network: KiteNetworkName): Readonly<KiteNetworkConfig> {
  switch (network) {
    case 'testnet':
      return KITE_TESTNET_CONFIG;
    case 'mainnet':
      return KITE_MAINNET_CONFIG;
    default:
      throw new RangeError(`Unknown Kite network: ${String(network)}`);
  }
}

/** Looks up the frozen shipped configuration by Kite chain ID. */
export function getKiteNetworkConfigByChainId(chainId: number): Readonly<KiteNetworkConfig> {
  if (chainId === KITE_TESTNET_CONFIG.chainId) return KITE_TESTNET_CONFIG;
  if (chainId === KITE_MAINNET_CONFIG.chainId) return KITE_MAINNET_CONFIG;
  throw new RangeError(`Unsupported Kite chain ID: ${String(chainId)}`);
}
