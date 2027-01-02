import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/merge-pruner-archives.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeArchive(dir: string, name: string, lines: Array<Record<string, unknown> | string>) {
  const file = join(dir, name);
  const text = lines.map((line) => (typeof line === 'string' ? line : JSON.stringify(line))).join('\n') + '\n';
  writeFileSync(file, text, 'utf8');
  return file;
}

describe('merge-pruner-archives example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or wrong argument counts', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/merge-pruner-archives\.cjs/);

    for (const args of [['--unknown'], ['one.jsonl'], ['a.jsonl', 'b.jsonl', 'c.jsonl']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/merge-pruner-archives\.cjs/);
    }
  });

  it('merges the built-in sample archives and skips an exact duplicate', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const records = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
    expect(records).toEqual([
      {
        agentId: '0x' + 'aa'.repeat(32),
        epoch: '9007199254740993',
        anchoredTimestamp: 1700000000000,
        attestationDigest: '0x' + '11'.repeat(32),
      },
      {
        agentId: '0x' + 'bb'.repeat(32),
        epoch: '2',
        anchoredTimestamp: 1700000001000,
        attestationDigest: '0x' + '22'.repeat(32),
      },
      {
        agentId: '0x' + 'aa'.repeat(32),
        epoch: (2n ** 256n - 1n).toString(),
        anchoredTimestamp: 1700000002000,
        attestationDigest: '0x' + '33'.repeat(32),
      },
    ]);
  });

  it('merges two files in first-seen order and ignores case-only duplicate variants', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-merge-archives-'));
    try {
      const first = {
        agentId: '0x' + 'AB'.repeat(32),
        epoch: '9007199254740993',
        anchoredTimestamp: 100,
        attestationDigest: '0x' + 'CD'.repeat(32),
      };
      const appended = {
        agentId: '0x' + 'ab'.repeat(32),
        epoch: '9007199254740994',
        anchoredTimestamp: 50,
        attestationDigest: '0x' + 'ef'.repeat(32),
      };
      const fileA = writeArchive(dir, 'a.jsonl', [first, '']);
      const fileB = writeArchive(dir, 'b.jsonl', [
        { ...first, agentId: first.agentId.toLowerCase(), attestationDigest: first.attestationDigest.toLowerCase() },
        appended,
      ]);

      const result = run([fileA, fileB]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const records = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
      expect(records).toEqual([first, appended]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 on conflicting duplicate records and reports both sources', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-merge-archives-'));
    try {
      const record = {
        agentId: '0x' + '11'.repeat(32),
        epoch: '7',
        anchoredTimestamp: 100,
        attestationDigest: '0x' + '22'.repeat(32),
      };
      const fileA = writeArchive(dir, 'a.jsonl', [record]);
      const fileB = writeArchive(dir, 'b.jsonl', [
        { ...record, anchoredTimestamp: 200 },
      ]);

      const result = run([fileA, fileB]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('b.jsonl:1: conflicting records');
      expect(result.stderr).toContain(record.agentId);
      expect(result.stderr).toContain('epoch 7');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects invalid records with exit 1 and malformed files with exit 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-merge-archives-'));
    try {
      const valid = {
        agentId: '0x' + '11'.repeat(32),
        epoch: '1',
        anchoredTimestamp: 100,
        attestationDigest: '0x' + '22'.repeat(32),
      };
      const second = writeArchive(dir, 'valid.jsonl', [valid]);

      const invalidCases: Array<{ name: string; line: Record<string, unknown> | string; message: RegExp }> = [
        { name: 'zero-epoch.jsonl', line: { ...valid, epoch: '0' }, message: /epoch must be a canonical positive decimal uint256 string/ },
        { name: 'unsafe-epoch.jsonl', line: { ...valid, epoch: '1'.padStart(2, '0') }, message: /canonical positive decimal/ },
        { name: 'bad-hex.jsonl', line: { ...valid, agentId: '0x1234' }, message: /agentId must be a 32-byte hex string/ },
        { name: 'unknown-field.jsonl', line: { ...valid, extra: true }, message: /unknown field "extra"/ },
        { name: 'bad-timestamp.jsonl', line: { ...valid, anchoredTimestamp: 0 }, message: /anchoredTimestamp must be a positive finite number/ },
        { name: 'too-large-epoch.jsonl', line: { ...valid, epoch: (2n ** 256n).toString() }, message: /canonical positive decimal uint256 string/ },
      ];
      for (const testCase of invalidCases) {
        const file = writeArchive(dir, testCase.name, [testCase.line]);
        const result = run([file, second]);
        expect(result.status, testCase.name).toBe(1);
        expect(result.stdout, testCase.name).toBe('');
        expect(result.stderr, testCase.name).toMatch(testCase.message);
        expect(result.stderr, testCase.name).toContain(`${testCase.name}:1`);
      }

      const malformed = writeArchive(dir, 'malformed.jsonl', [valid, '{not json']);
      const malformedResult = run([malformed, second]);
      expect(malformedResult.status).toBe(2);
      expect(malformedResult.stdout).toBe('');
      expect(malformedResult.stderr).toContain('malformed.jsonl:2: invalid JSON');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports unreadable input files with exit 2', () => {
    const result = run(['/no/such/archive.jsonl', '/no/such/other.jsonl']);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Unable to read /no/such/archive.jsonl');
  });
});
