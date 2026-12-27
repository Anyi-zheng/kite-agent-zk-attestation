import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const script = fileURLToPath(new URL('../examples/restore-state-tree.cjs', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('restore-state-tree example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc');
      execFileSync(process.execPath, [compiler, '-p', 'tsconfig.json'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  }, 60000);

  it('restores its sample snapshot and isolates the appended copy', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Snapshot root: 0x[0-9a-f]{64}$/m);
    expect(result.stdout).toContain('Verified 3 inclusion paths after restore');
    expect(result.stdout).toContain('Original tree unchanged after appending to restored copy');
    expect(result.stderr).toBe('');
  });

  it('accepts -h and --help while rejecting invalid argument shapes', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/restore-state-tree\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['one.json', 'two.json']]) {
      const invalid = run(args);
      expect(invalid.status).toBe(2);
      expect(invalid.stderr).toMatch(/^Usage: node examples\/restore-state-tree\.cjs/);
    }
  });

  it('restores a snapshot file and verifies every inclusion path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-restore-tree-'));
    try {
      const leaves = ['11', '22', '33', '44', '55'].map(byte => `0x${byte.repeat(32)}`);
      const file = join(dir, 'snapshot.json');
      writeFileSync(file, JSON.stringify(leaves));

      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^Restored root: 0x[0-9a-f]{64}$/m);
      expect(result.stdout).toContain('Leaf count: 5');
      expect(result.stdout).toContain('Verified 5 inclusion paths');
      expect(result.stderr).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports unreadable files and malformed JSON as input errors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-restore-tree-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read snapshot');

      const badJson = join(dir, 'bad.json');
      writeFileSync(badJson, '{not json');
      const malformed = run([badJson]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read snapshot');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects invalid snapshot contents without printing a root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-restore-tree-'));
    try {
      for (const content of ['null', '[]', '{"leaves":[]}', '["0x1234"]']) {
        const file = join(dir, 'invalid.json');
        writeFileSync(file, content);
        const result = run([file]);
        expect(result.status).toBe(1);
        expect(result.stderr).toMatch(/^Invalid snapshot: /m);
        expect(result.stdout).toBe('');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
