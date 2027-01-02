import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/export-pruner-archive.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const bytes32 = (byte: string) => `0x${byte.repeat(32)}`;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function parseJsonl(stdout: string) {
  return stdout.trimEnd().split('\n').map((line) => JSON.parse(line));
}

describe('export-pruner-archive example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/export-pruner-archive\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('Usage: node examples/export-pruner-archive.cjs');
  });

  it('exports the deterministic sample archive as JSONL without losing bigint epochs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const records = parseJsonl(result.stdout);
    expect(records).toHaveLength(4);
    expect(records.map((record) => record.epoch)).toEqual([
      '1',
      '2',
      '1',
      '9007199254740993',
    ]);
    expect(records[0]).toEqual({
      agentId: bytes32('11'),
      epoch: '1',
      anchoredTimestamp: 1_700_000_000_000,
      attestationDigest: bytes32('aa'),
    });
    expect(records[3].agentId).toBe(bytes32('11'));
  });

  it('exports a provided JSON archive file and preserves identifier casing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruner-export-'));
    try {
      const input = [
        {
          agentId: `0x${'AB'.repeat(32)}`,
          epoch: '7',
          anchoredTimestamp: 1_700_000_000_000,
          attestationDigest: `0x${'cd'.repeat(32)}`,
        },
        {
          agentId: bytes32('22'),
          epoch: '123456789012345678901234567890',
          anchoredTimestamp: 1_700_000_001_000,
          attestationDigest: bytes32('ef'),
        },
      ];
      const inputFile = join(dir, 'archive.json');
      writeFileSync(inputFile, JSON.stringify(input));

      const result = run([inputFile]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(parseJsonl(result.stdout)).toEqual(input);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes the JSONL archive with --out and reports the exported count', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruner-export-'));
    try {
      const outFile = join(dir, 'archive.jsonl');
      const result = run(['--out', outFile]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(`Exported 4 record(s) to ${outFile}\n`);
      const records = parseJsonl(readFileSync(outFile, 'utf8'));
      expect(records).toHaveLength(4);
      expect(records[3].epoch).toBe('9007199254740993');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects malformed archive inputs with a non-zero exit code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruner-export-'));
    try {
      const nonArray = join(dir, 'non-array.json');
      writeFileSync(nonArray, JSON.stringify({ records: [] }));
      const nonArrayResult = run([nonArray]);
      expect(nonArrayResult.status).toBe(2);
      expect(nonArrayResult.stderr).toContain('JSON array');

      const badEpoch = join(dir, 'bad-epoch.json');
      writeFileSync(badEpoch, JSON.stringify([{
        agentId: bytes32('11'),
        epoch: '01',
        anchoredTimestamp: 1_700_000_000_000,
        attestationDigest: bytes32('aa'),
      }]));
      const badEpochResult = run([badEpoch]);
      expect(badEpochResult.status).toBe(2);
      expect(badEpochResult.stderr).toContain('canonical positive decimal string');

      const badHex = join(dir, 'bad-hex.json');
      writeFileSync(badHex, JSON.stringify([{
        agentId: '0xzz',
        epoch: '1',
        anchoredTimestamp: 1_700_000_000_000,
        attestationDigest: bytes32('aa'),
      }]));
      const badHexResult = run([badHex]);
      expect(badHexResult.status).toBe(2);
      expect(badHexResult.stderr).toContain('invalid record 0');

      const malformedJson = join(dir, 'malformed.json');
      writeFileSync(malformedJson, '{not json');
      const malformedResult = run([malformedJson]);
      expect(malformedResult.status).toBe(2);
      expect(malformedResult.stderr).toContain('Unable to read archive');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
