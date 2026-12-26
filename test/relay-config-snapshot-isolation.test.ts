import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG, type KiteNetworkConfig } from '../src/types.js';

function mutableConfig(): KiteNetworkConfig {
  return { ...KITE_TESTNET_CONFIG };
}

describe('KiteZKAttestationRelay network config snapshots', () => {
  it('isolates the stored config from mutations to the caller object after construction', () => {
    const config = mutableConfig();
    const relay = new KiteZKAttestationRelay(config, () => true);

    config.name = 'Mutated Network';
    config.chainId = 1;
    config.rpcUrl = 'https://evil.example';
    config.contractAddress = ('0x' + '11'.repeat(20)) as unknown as KiteNetworkConfig['contractAddress'];
    config.facilitatorUrl = 'https://evil.example';

    expect(relay.getNetworkConfig()).toEqual(KITE_TESTNET_CONFIG);
  });

  it('returns a fresh config copy on every call', () => {
    const relay = new KiteZKAttestationRelay(mutableConfig(), () => true);
    const first = relay.getNetworkConfig();

    first.name = 'Edited';
    first.chainId = 999;
    first.rpcUrl = 'https://edited.example';

    expect(relay.getNetworkConfig()).toEqual(KITE_TESTNET_CONFIG);
    expect(relay.getNetworkConfig()).not.toBe(first);
    expect(relay.getNetworkConfig()).not.toBe(relay.getNetworkConfig());
  });

  it('keeps relay instances built from the same mutable config independent', () => {
    const shared = { ...KITE_MAINNET_CONFIG };
    const first = new KiteZKAttestationRelay(shared, () => true);
    const second = new KiteZKAttestationRelay(shared, () => true);

    shared.rpcUrl = 'https://changed.example';
    first.getNetworkConfig().name = 'Edited first';

    expect(first.getNetworkConfig()).toEqual(KITE_MAINNET_CONFIG);
    expect(second.getNetworkConfig()).toEqual(KITE_MAINNET_CONFIG);
  });

  it('rejects an invalid config at construction and accepts it once repaired before another call', () => {
    const config = { ...KITE_TESTNET_CONFIG, chainId: 0 };

    expect(() => new KiteZKAttestationRelay(config, () => true)).toThrow(/chain ID/);

    config.chainId = KITE_TESTNET_CONFIG.chainId;
    expect(() => new KiteZKAttestationRelay(config, () => true)).not.toThrow();
  });
});
