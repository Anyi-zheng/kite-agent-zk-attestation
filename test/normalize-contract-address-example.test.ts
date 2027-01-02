import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/normalize-contract-address.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('normalize-contract-address example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or empty arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/normalize-contract-address\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/normalize-contract-address\.cjs/);
    }
  });

  it('prints the checksummed contract addresses for both bundled presets', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(`${KITE_TESTNET_CONFIG.name}: ${KITE_TESTNET_CONFIG.contractAddress}`);
    expect(result.stdout).toContain(`${KITE_MAINNET_CONFIG.name}: ${KITE_MAINNET_CONFIG.contractAddress}`);
  });

  it('accepts lowercase input and normalizes it to the EIP-55 checksum form', () => {
    const lowercase = KITE_TESTNET_CONFIG.contractAddress.toLowerCase();
    const result = run([lowercase]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe(KITE_TESTNET_CONFIG.contractAddress);
  });

  it('rejects malformed addresses and mixed-case addresses with a bad checksum', () => {
    const badChecksum = `${KITE_TESTNET_CONFIG.contractAddress.slice(0, 4)}${KITE_TESTNET_CONFIG.contractAddress.slice(4).toUpperCase()}`;
    for (const candidate of ['not-an-address', '0x1234', badChecksum]) {
      const result = run([candidate]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Invalid contract address: /);
    }
  });
});
