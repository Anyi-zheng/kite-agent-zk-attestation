import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type KiteNetworkConfig } from '../src/types.js';

const fields = ['rpcUrl', 'facilitatorUrl'] as const;
const label = (field: typeof fields[number]) => field === 'rpcUrl' ? 'RPC' : 'Facilitator';

describe('relay endpoint string contract', () => {
  it.each(fields)('rejects a mutable URL object in %s', (field) => {
    const endpoint = new URL(KITE_TESTNET_CONFIG[field]);
    const config = { ...KITE_TESTNET_CONFIG, [field]: endpoint } as unknown as KiteNetworkConfig;

    // URL解析会隐式转字符串，但存储快照不能仍引用可在构造后被改写的URL对象。
    expect(() => new KiteZKAttestationRelay(config)).toThrow(`${label(field)} URL must be a string`);
  });

  it.each(fields)('rejects a coercible object in %s without calling it', (field) => {
    let calls = 0;
    const endpoint = { toString: () => { calls++; return KITE_TESTNET_CONFIG[field]; } };
    const config = { ...KITE_TESTNET_CONFIG, [field]: endpoint } as unknown as KiteNetworkConfig;

    expect(() => new KiteZKAttestationRelay(config)).toThrow(`${label(field)} URL must be a string`);
    expect(calls).toBe(0);
  });

  it('preserves valid string endpoints and independent configuration copies', () => {
    const input = { ...KITE_TESTNET_CONFIG };
    const relay = new KiteZKAttestationRelay(input);
    const copy = relay.getNetworkConfig();
    input.rpcUrl = 'https://input.example/rpc';
    copy.facilitatorUrl = 'https://copy.example/facilitator';

    // 合法字符串是不可变值；调用方输入及返回副本的改写仍不能影响relay保存的配置。
    expect(relay.getNetworkConfig()).toEqual(KITE_TESTNET_CONFIG);
    for (const field of fields) expect(typeof relay.getNetworkConfig()[field]).toBe('string');
  });
});
