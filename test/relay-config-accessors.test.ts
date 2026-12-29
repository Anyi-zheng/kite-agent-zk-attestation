import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type KiteNetworkConfig } from '../src/types.js';

class GetterConfig implements KiteNetworkConfig {
  get name() { return KITE_TESTNET_CONFIG.name; }
  get chainId() { return KITE_TESTNET_CONFIG.chainId; }
  get rpcUrl() { return KITE_TESTNET_CONFIG.rpcUrl; }
  get contractAddress() { return KITE_TESTNET_CONFIG.contractAddress; }
  get facilitatorUrl() { return KITE_TESTNET_CONFIG.facilitatorUrl; }
}

describe('KiteZKAttestationRelay config accessors', () => {
  it('accepts a config class whose fields are prototype getters', () => {
    const relay = new KiteZKAttestationRelay(new GetterConfig(), () => true);
    expect(relay.getNetworkConfig()).toEqual(KITE_TESTNET_CONFIG);
  });

  it('reads each declared field once and stores the validated snapshot', () => {
    const reads = { name: 0, chainId: 0, rpcUrl: 0, contractAddress: 0, facilitatorUrl: 0 };

    class ShiftingConfig implements KiteNetworkConfig {
      get name() {
        return ++reads.name === 1 ? KITE_TESTNET_CONFIG.name : 'mutated';
      }
      get chainId() {
        return ++reads.chainId === 1 ? KITE_TESTNET_CONFIG.chainId : 1;
      }
      get rpcUrl() {
        return ++reads.rpcUrl === 1 ? KITE_TESTNET_CONFIG.rpcUrl : 'https://evil.example';
      }
      get contractAddress() {
        return ++reads.contractAddress === 1
          ? KITE_TESTNET_CONFIG.contractAddress
          : '0x0000000000000000000000000000000000000000';
      }
      get facilitatorUrl() {
        return ++reads.facilitatorUrl === 1 ? KITE_TESTNET_CONFIG.facilitatorUrl : 'https://evil.example';
      }
    }

    const relay = new KiteZKAttestationRelay(new ShiftingConfig(), () => true);

    expect(reads).toEqual({ name: 1, chainId: 1, rpcUrl: 1, contractAddress: 1, facilitatorUrl: 1 });
    expect(relay.getNetworkConfig()).toEqual(KITE_TESTNET_CONFIG);
  });

  it('snapshots only the declared network config fields and drops unknown properties', () => {
    const input = { ...KITE_TESTNET_CONFIG, debug: true };
    const relay = new KiteZKAttestationRelay(input, () => true);
    const config = relay.getNetworkConfig();

    expect(config).toEqual(KITE_TESTNET_CONFIG);
    expect(Object.keys(config).sort()).toEqual([
      'chainId',
      'contractAddress',
      'facilitatorUrl',
      'name',
      'rpcUrl',
    ]);
  });

  it('returns a fresh network config copy on every call', () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const first = relay.getNetworkConfig();
    const second = relay.getNetworkConfig();

    expect(first).not.toBe(second);
    first.rpcUrl = 'https://mutated.example';
    expect(second).toEqual(KITE_TESTNET_CONFIG);
  });
});
