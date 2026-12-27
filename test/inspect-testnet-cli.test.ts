import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const require = createRequire(import.meta.url);
const { parseInspectArgs } = require('../examples/inspect-testnet.cjs');

const NETWORKS = { testnet: KITE_TESTNET_CONFIG, mainnet: KITE_MAINNET_CONFIG };
const script = fileURLToPath(new URL('../examples/inspect-testnet.cjs', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('examples/inspect-testnet CLI argument contract', () => {
  it('rejects non-array argv and non-string arguments instead of coercing them', () => {
    expect(() => parseInspectArgs(null, NETWORKS)).toThrow('argv must be an array of strings');
    expect(() => parseInspectArgs('--help', NETWORKS)).toThrow('argv must be an array of strings');
    expect(() => parseInspectArgs([1], NETWORKS)).toThrow('CLI arguments must be strings');
    expect(() => parseInspectArgs(['--help', 1], NETWORKS)).toThrow('CLI arguments must be strings');
    expect(() => parseInspectArgs(['--network', {}], NETWORKS)).toThrow('Missing value for --network');
  });

  it.each(['--network', '--agent-id', '--from-block', '--rpc-url'])(
    'rejects missing or duplicate %s options',
    (flag) => {
      expect(() => parseInspectArgs([flag], NETWORKS)).toThrow(`Missing value for ${flag}`);
      expect(() => parseInspectArgs([flag, '--from-block'], NETWORKS)).toThrow(`Missing value for ${flag}`);
      expect(() => parseInspectArgs([flag, 'first', flag, 'second'], NETWORKS))
        .toThrow(`Duplicate option "${flag}"`);
    }
  );

  it('normalizes --network and rejects prototype property names', () => {
    const parsed = parseInspectArgs(['--network', ' MainNet '], NETWORKS);
    expect(parsed.network).toBe('mainnet');
    expect(parsed.config).toBe(KITE_MAINNET_CONFIG);

    for (const name of ['toString', '__proto__', 'constructor']) {
      expect(() => parseInspectArgs(['--network', name], NETWORKS)).toThrow(/Unsupported --network/);
    }
  });

  it.each(['0x10', '1e3', '1.5', '+1', ' 5', '-1', '1_000', ''])(
    'rejects non-decimal --from-block value %j',
    (fromBlock) => {
      expect(() => parseInspectArgs(['--from-block', fromBlock], NETWORKS))
        .toThrow('--from-block must be a non-negative integer');
    }
  );

  it.each([
    'not a url',
    'ftp://rpc.example.invalid',
    'wss://rpc.example.invalid',
    'https://user@rpc.example.invalid',
    'https://:secret@rpc.example.invalid',
  ])('rejects unsupported or credentialed --rpc-url %s', (rpcUrl) => {
    expect(() => parseInspectArgs(['--rpc-url', rpcUrl], NETWORKS))
      .toThrow(/--rpc-url must be (a valid HTTP\(S\) URL|an HTTP\(S\) URL without embedded credentials)/);
  });

  it('accepts uppercase agent IDs and an explicit zero from-block', () => {
    const parsed = parseInspectArgs([
      '--agent-id', `0x${'AB'.repeat(32)}`,
      '--from-block', '0',
    ], NETWORKS);
    expect(parsed.agentId).toBe(`0x${'AB'.repeat(32)}`);
    expect(parsed.fromBlock).toBe(0n);
  });

  it('prints usage to stdout and exits 0 for --help', () => {
    const result = run(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Usage: node examples\/inspect-testnet\.cjs/);
    expect(result.stderr).toBe('');
  });

  it.each([
    [['--unknown'], 'Error: Unknown argument "--unknown". Run with --help for usage.'],
    [['--agent-id'], 'Error: Missing value for --agent-id'],
    [['--rpc-url', 'https://rpc.example.invalid', '--rpc-url', 'https://other.invalid'],
      'Error: Duplicate option "--rpc-url"'],
  ])('reports CLI argument failures on stderr with exit 1: %j', (args, message) => {
    const result = run(args);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr.trim()).toBe(message);
  });
});
