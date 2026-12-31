import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const script = fileURLToPath(new URL('../examples/check-network-config.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

beforeAll(() => {
  if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
  }
});

describe('network config checker CLI', () => {
  it('prints usage for help and rejects bad argument counts without running', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/check-network-config\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json'], ['-config.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/check-network-config\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('validates both shipped network configurations without a file argument', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe([
      `Valid network config: ${KITE_TESTNET_CONFIG.name} (chainId ${KITE_TESTNET_CONFIG.chainId}, contract ${KITE_TESTNET_CONFIG.contractAddress})`,
      `Valid network config: ${KITE_MAINNET_CONFIG.name} (chainId ${KITE_MAINNET_CONFIG.chainId}, contract ${KITE_MAINNET_CONFIG.contractAddress})`,
      '',
    ].join('\n'));
  });

  it('validates a JSON config file and accepts single-case addresses', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-network-config-'));
    try {
      const file = join(dir, 'network.json');
      writeFileSync(file, JSON.stringify({
        ...KITE_TESTNET_CONFIG,
        contractAddress: KITE_TESTNET_CONFIG.contractAddress.toLowerCase(),
      }));
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(
        `Valid network config: ${KITE_TESTNET_CONFIG.name} (chainId ${KITE_TESTNET_CONFIG.chainId}, contract ${KITE_TESTNET_CONFIG.contractAddress.toLowerCase()})\n`
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports invalid configs and unreadable files with distinct exit codes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-network-config-'));
    try {
      const invalid = [
        [{ ...KITE_TESTNET_CONFIG, chainId: 0 }, /chain ID/],
        [{ ...KITE_TESTNET_CONFIG, contractAddress: '0x' + '0'.repeat(40) }, /zero address/],
        [{ ...KITE_TESTNET_CONFIG, rpcUrl: 'not-a-url' }, /RPC URL/],
      ] as const;
      for (const [index, [config, pattern]] of invalid.entries()) {
        const file = join(dir, `invalid-${index}.json`);
        writeFileSync(file, JSON.stringify(config));
        const result = run([file]);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/^Invalid network config: /);
        expect(result.stderr).toMatch(pattern);
      }

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const badJson = run([malformed]);
      expect(badJson.status).toBe(2);
      expect(badJson.stderr).toMatch(/^Unable to read network config: /);

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/^Unable to read network config: /);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
