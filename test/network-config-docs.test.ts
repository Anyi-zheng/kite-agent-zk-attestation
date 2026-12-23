import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const doc = readFileSync(new URL('../docs/network-configuration.md', import.meta.url), 'utf8');

describe('shipped network configuration', () => {
  it('keeps the documented Kite Testnet connection values', () => {
    expect(KITE_TESTNET_CONFIG).toEqual({
      name: 'Kite Testnet',
      chainId: 2368,
      rpcUrl: 'https://rpc-testnet.gokite.ai',
      contractAddress: '0x89c57532A1553FBe98a008fe3960098f9E7C0572',
      facilitatorUrl: 'https://facilitator-testnet.gokite.ai',
    });
  });

  it('keeps the documented Kite Mainnet connection values', () => {
    expect(KITE_MAINNET_CONFIG).toEqual({
      name: 'Kite Mainnet',
      chainId: 2366,
      rpcUrl: 'https://rpc.gokite.ai',
      contractAddress: '0x2A1553fbe98a008fe3960098f9e7c057289C5753',
      facilitatorUrl: 'https://facilitator.gokite.ai',
    });
  });
});

describe('network configuration documentation', () => {
  it.each([KITE_TESTNET_CONFIG, KITE_MAINNET_CONFIG])(
    'documents every field of $name',
    (config) => {
      expect(doc).toContain(config.name);
      expect(doc).toContain(`\`${config.chainId}\``);
      expect(doc).toContain(config.rpcUrl);
      expect(doc).toContain(config.contractAddress);
      expect(doc).toContain(config.facilitatorUrl);
    }
  );

  it('documents the character restrictions enforced on names and endpoint URLs', () => {
    expect(doc).toContain(
      '`name` is a non-empty string after trimming and must not contain control'
    );
    expect(doc).toContain('must not contain whitespace or control');
  });
});
