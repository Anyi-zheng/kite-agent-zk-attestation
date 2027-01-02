import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/check-pruning-filter.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withFilterFile(value: unknown, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-filter-'));
  try {
    const file = join(dir, 'filter.json');
    writeFileSync(file, JSON.stringify(value));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('pruning filter validation CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments without reading files', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/check-pruning-filter\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/check-pruning-filter\.cjs/);

    const extra = run(['one.json', 'two.json']);
    expect(extra.status).toBe(2);
  });

  it('prints the normalized sample filter with its threshold as a decimal string', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      maxAgeMs: 86_400_000,
      retentionEpochThreshold: '9007199254740993',
      targetAgentIds: ['0x' + '11'.repeat(32), '0x' + 'ab'.repeat(32)],
    });
  });

  it('normalizes a valid file and allows an empty filter object', () => {
    withFilterFile({
      targetAgentIds: ['0x1234', '0xABcd'],
      retentionEpochThreshold: '0',
      maxAgeMs: 0,
    }, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        maxAgeMs: 0,
        retentionEpochThreshold: '0',
        targetAgentIds: ['0x1234', '0xABcd'],
      });
    });

    withFilterFile({}, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({});
    });
  });

  it('rejects unreadable or malformed JSON with exit code 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-filter-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const result = run([malformed]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Unable to read pruning filter:/);

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/^Unable to read pruning filter:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['non-object filter', null],
    ['array filter', []],
    ['unknown field', { maxRetentionMs: 10 }],
    ['negative maxAgeMs', { maxAgeMs: -1 }],
    ['non-numeric maxAgeMs', { maxAgeMs: '1000' }],
    ['null maxAgeMs', { maxAgeMs: null }],
    ['numeric threshold', { retentionEpochThreshold: 10 }],
    ['negative threshold string', { retentionEpochThreshold: '-1' }],
    ['threshold with leading zero', { retentionEpochThreshold: '0100' }],
    ['threshold above uint256', { retentionEpochThreshold: (2n ** 256n).toString() }],
    ['non-array targetAgentIds', { targetAgentIds: '0x1234' }],
    ['odd-length targetAgentIds entry', { targetAgentIds: ['0x123'] }],
    ['non-hex targetAgentIds entry', { targetAgentIds: ['not-hex'] }],
  ] as const)('rejects %s with exit code 1', (_label, filter) => {
    withFilterFile(filter, (file) => {
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/^Invalid pruning filter:/);
      expect(result.stdout).toBe('');
    });
  });
});
