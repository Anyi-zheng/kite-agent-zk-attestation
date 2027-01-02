import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeFunctionData, getAddress, parseAbi } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-x402-authorization-state-call.cjs', import.meta.url));
const abi = parseAbi([
  'function authorizationState(address authorizer, bytes32 nonce) view returns (bool)',
]);

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeJson(value: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'kite-x402-state-'));
  tempDirs.push(dir);
  const file = join(dir, 'query.json');
  writeFileSync(file, JSON.stringify(value));
  return file;
}

function sampleQuery() {
  return {
    authorizer: '0x' + '11'.repeat(20),
    nonce: '0x' + '22'.repeat(32),
  };
}

function decodeCalldata(calldata: string) {
  const decoded = decodeFunctionData({ abi, data: calldata as `0x${string}` });
  expect(decoded.functionName).toBe('authorizationState');
  return decoded.args;
}

describe('encode-x402-authorization-state-call example CLI', () => {
  it('prints usage for help and rejects malformed CLI arguments without stdout', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-x402-authorization-state-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['a.json', 'extra'], ['-x']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/encode-x402-authorization-state-call\.cjs/);
    }
    const missing = run([join(tmpdir(), 'kite-x402-state-missing-file.json')]);
    expect(missing.status).toBe(2);
    expect(missing.stdout).toBe('');
    expect(missing.stderr).toMatch(/^Invalid authorization state query: unable to read authorization state JSON:/);
  });

  it('encodes the deterministic sample query', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const args = decodeCalldata(report.calldata);
    expect(args[0]).toBe(getAddress('0x' + '11'.repeat(20)));
    expect(args[1]).toBe('0x' + '22'.repeat(32));
    expect(report.authorizer).toBe(getAddress('0x' + '11'.repeat(20)));
    expect(report.nonce).toBe('0x' + '22'.repeat(32));
  });

  it('normalizes address checksums and nonce casing from a JSON file', () => {
    const input = {
      authorizer: '0x' + 'AA'.repeat(20),
      nonce: '0x' + 'AB'.repeat(32),
    };
    const result = run([writeJson(input)]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    expect(report.authorizer).toBe(getAddress(input.authorizer));
    expect(report.nonce).toBe(input.nonce.toLowerCase());
    const args = decodeCalldata(report.calldata);
    expect(args[0]).toBe(getAddress(input.authorizer));
    expect(args[1]).toBe(input.nonce.toLowerCase());
  });

  it('rejects invalid query objects without writing to stdout', () => {
    const cases: Array<[string, unknown]> = [
      ['not an object', []],
      ['unknown field', { ...sampleQuery(), value: '1' }],
      ['bad authorizer', { ...sampleQuery(), authorizer: '0x1234' }],
      ['bad authorizer characters', { ...sampleQuery(), authorizer: '0x' + 'zz'.repeat(20) }],
      ['missing authorizer', { nonce: sampleQuery().nonce }],
      ['numeric authorizer', { ...sampleQuery(), authorizer: 123 }],
      ['bad nonce short', { ...sampleQuery(), nonce: '0x1234' }],
      ['bad nonce odd length', { ...sampleQuery(), nonce: '0x' + '2'.repeat(63) }],
      ['missing nonce', { authorizer: sampleQuery().authorizer }],
      ['non-string nonce', { ...sampleQuery(), nonce: 42 }],
    ];
    for (const [label, input] of cases) {
      const result = run([writeJson(input)]);
      expect(result.status, label).toBe(2);
      expect(result.stdout, label).toBe('');
      expect(result.stderr, label).toMatch(/^Invalid authorization state query:/);
    }
  });
});
