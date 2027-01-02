import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/pruner-archive-jsonl.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentA = '0x' + 'aa'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function record(overrides: Record<string, unknown> = {}) {
  return {
    agentId: agentA,
    epoch: '42',
    anchoredTimestamp: 1_700_000_000_000,
    attestationDigest: '0x' + '01'.repeat(32),
    ...overrides,
  };
}

describe('pruner archive JSONL example CLI', () => {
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
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/pruner-archive-jsonl\.cjs/);

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/pruner-archive-jsonl\.cjs/);

    const extra = run(['a.jsonl', 'b.jsonl']);
    expect(extra.status).toBe(2);
  });

  it('round-trips the built-in sample with lossless large epochs and case-folded agent totals', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Exported 3 JSONL records');
    expect(result.stdout).toContain('Loaded 3 record(s) for 2 agent(s)');
    expect(result.stdout).toContain(`${agentA} records=2 maxEpoch=9007199254740993`);
    expect(result.stdout).toContain(`${agentB} records=1 maxEpoch=1`);
  });

  it('loads a JSONL file, ignores blank lines, and aggregates mixed-case agent ids', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-archive-jsonl-'));
    try {
      const file = join(dir, 'archive.jsonl');
      const lines = [
        JSON.stringify(record()),
        '',
        JSON.stringify(record({ agentId: agentA.toUpperCase().replace('0X', '0x'), epoch: '9007199254740993' })),
        JSON.stringify(record({ agentId: agentB, epoch: '7', attestationDigest: '0x' + '02'.repeat(32) })),
      ];
      writeFileSync(file, lines.join('\n') + '\n');

      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Loaded 3 record(s) for 2 agent(s)');
      expect(result.stdout).toContain(`${agentA} records=2 maxEpoch=9007199254740993`);
      expect(result.stdout).toContain(`${agentB} records=1 maxEpoch=7`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects malformed JSONL records with the failing line number', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-archive-jsonl-'));
    try {
      const cases: Array<[string, RegExp]> = [
        ['{not json', /line 1: invalid JSON/],
        [JSON.stringify([]), /line 1: record must be a JSON object/],
        [JSON.stringify(record({ epoch: 42 })), /line 1: epoch must be a positive decimal string/],
        [JSON.stringify(record({ epoch: '042' })), /line 1: epoch must be a positive decimal string/],
        [JSON.stringify(record({ extra: true })), /line 1: unknown field extra/],
        [JSON.stringify(record({ attestationDigest: 'not-hex' })), /line 1: .*attestationDigest/],
      ];
      for (const [content, pattern] of cases) {
        const file = join(dir, 'invalid.jsonl');
        writeFileSync(file, content + '\n');
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stderr).toMatch(pattern);
      }

      const secondLineFile = join(dir, 'second-line-invalid.jsonl');
      writeFileSync(secondLineFile, `${JSON.stringify(record())}\n${JSON.stringify(record({ epoch: '0' }))}\n`);
      const secondLineResult = run([secondLineFile]);
      expect(secondLineResult.status).toBe(2);
      expect(secondLineResult.stderr).toContain('line 2: epoch must be a positive decimal string');

      const empty = join(dir, 'empty.jsonl');
      writeFileSync(empty, '\n  \n');
      const emptyResult = run([empty]);
      expect(emptyResult.status).toBe(2);
      expect(emptyResult.stderr).toContain('archive contains no records');

      const missingResult = run([join(dir, 'missing.jsonl')]);
      expect(missingResult.status).toBe(2);
      expect(missingResult.stderr).toContain('Unable to load archive');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
