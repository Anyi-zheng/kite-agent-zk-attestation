import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/compare-pruning-reports.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentA = '0x' + '11'.repeat(32);
const agentB = '0x' + '22'.repeat(32);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function report(
  prunedEpochs: Array<{ agentId: string; epoch: string }>,
  scannedCount = prunedEpochs.length,
  retainedCount = 0
) {
  return {
    scannedCount,
    prunedCount: prunedEpochs.length,
    retainedCount,
    prunedEpochs,
  };
}

describe('compare-pruning-reports example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments without writing output', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/compare-pruning-reports\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [
      ['--unknown'],
      ['only-one.json'],
      ['', 'after.json'],
      ['a.json', 'b.json', 'c.json'],
      ['-x', 'y.json'],
    ]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/compare-pruning-reports\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('compares the built-in sample previews deterministically', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const output = JSON.parse(result.stdout);
    expect(output.before).toEqual({ scannedCount: 3, prunedCount: 1, retainedCount: 2 });
    expect(output.after).toEqual({ scannedCount: 3, prunedCount: 2, retainedCount: 1 });
    expect(output.added).toEqual([{ agentId: agentB, epoch: '1' }]);
    expect(output.removed).toEqual([]);
  });

  it('compares two saved report files and reports added and removed candidates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-compare-'));
    try {
      const beforeFile = join(dir, 'before.json');
      const afterFile = join(dir, 'after.json');
      writeFileSync(beforeFile, JSON.stringify(report([
        { agentId: agentA, epoch: '1' },
        { agentId: agentA, epoch: '4' },
      ], 4, 2)));
      writeFileSync(afterFile, JSON.stringify(report([
        { agentId: agentA.toLowerCase(), epoch: '1' },
        { agentId: agentB, epoch: '2' },
      ], 4, 2)));

      const result = run([beforeFile, afterFile]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const output = JSON.parse(result.stdout);
      expect(output.before).toEqual({ scannedCount: 4, prunedCount: 2, retainedCount: 2 });
      expect(output.after).toEqual({ scannedCount: 4, prunedCount: 2, retainedCount: 2 });
      expect(output.added).toEqual([{ agentId: agentB, epoch: '2' }]);
      expect(output.removed).toEqual([{ agentId: agentA, epoch: '4' }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('distinguishes read errors from inconsistent report validation errors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-compare-'));
    try {
      const validFile = join(dir, 'valid.json');
      writeFileSync(validFile, JSON.stringify(report([])));

      const missing = run([join(dir, 'missing.json'), validFile]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read pruning report');

      const badJson = join(dir, 'bad.json');
      writeFileSync(badJson, '{not json');
      const invalidJson = run([badJson, validFile]);
      expect(invalidJson.status).toBe(2);
      expect(invalidJson.stderr).toContain('Unable to read pruning report');

      const cases: Array<[unknown, string]> = [
        [{ ...report([]), prunedCount: 1 }, 'prunedCount does not match'],
        [{ ...report([]), scannedCount: 5 }, 'scannedCount does not equal'],
        [report([{ agentId: '0x123', epoch: '1' }]), 'must be a hex string'],
        [report([{ agentId: agentA, epoch: '01' }]), 'positive uint256 decimal string'],
        [report([{ agentId: agentA, epoch: (2n ** 256n).toString() }]), 'positive uint256 decimal string'],
      ];
      for (const [candidate, message] of cases) {
        const badFile = join(dir, 'bad-report.json');
        writeFileSync(badFile, JSON.stringify(candidate));
        const result = run([validFile, badFile]);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('Invalid pruning report');
        expect(result.stderr).toContain(message);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
