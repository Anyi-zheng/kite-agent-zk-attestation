import { createRequire } from 'node:module';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/preview-pruning.cjs', import.meta.url));

describe('archive preview CLI', () => {
  it.each([
    { args: ['--help'], status: 0 },
    { args: ['-h'], status: 0 },
    { args: ['--no-clobber'], status: 2 },
    { args: ['--no-clobber', '--help'], status: 2 },
    { args: ['--no-clobber', 'a', 'b'], status: 2 },
    { args: ['--output'], status: 2 },
    { args: ['--help', 'preview.json'], status: 2 },
    { args: ['monthly', 'preview.json'], status: 2 },
    { args: [''], status: 2 },
  ])('prints usage without writing files for $args', ({ args, status }) => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-preview-'));
    try {
      const files = args.filter(Boolean).map(arg => join(cwd, arg));
      for (const file of files) writeFileSync(file, 'keep');
      const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
      for (const file of files) expect(readFileSync(file, 'utf8')).toBe('keep');
      expect(result.status).toBe(status);
      expect(status === 0 ? result.stdout : result.stderr).toMatch(/^Usage: node examples\/preview-pruning\.cjs/);
      expect(status === 0 ? result.stderr : result.stdout).toBe('');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

describe('archive preview file output', () => {
  beforeAll(() => {
    const cwd = fileURLToPath(new URL('../', import.meta.url));
    if (!existsSync(join(cwd, 'dist', 'index.js'))) {
      const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc');
      execFileSync(process.execPath, [compiler, '-p', 'tsconfig.json'], { cwd });
    }
  }, 60000);

  it.each(['default', 'exclusive'])('reports a missing directory without leaking paths in %s mode', mode => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-output-'));
    try {
      const file = join(cwd, 'missing', 'private-report.json');
      const args = mode === 'exclusive' ? ['--no-clobber', file] : [file];
      const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr.trim()).toMatch(/^Could not write preview \(ENOENT\)[^\r\n]*$/);
      expect(result.stderr).not.toContain(file);
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('preserves existing bytes on conflict and still replaces by default', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-output-'));
    try {
      const file = join(cwd, 'monthly preview.json');
      writeFileSync(file, 'keep');
      const conflict = spawnSync(process.execPath, [script, '--no-clobber', file], { encoding: 'utf8' });
      expect(conflict.status).toBe(1);
      expect(conflict.stderr).toMatch(/already exists/);
      expect(conflict.stdout).toBe('');
      expect(readFileSync(file, 'utf8')).toBe('keep');
      expect(spawnSync(process.execPath, [script, file]).status).toBe(0);
      expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ scannedCount: 2, prunedCount: 1 });
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('allows exactly one of two competing writers to create a report', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-output-'));
    try {
      const file = join(cwd, 'preview.json');
      const write = () => new Promise<number | null>((resolve, reject) => {
        const child = spawn(process.execPath, [script, '--no-clobber', file], { stdio: 'ignore' });
        child.once('error', reject);
        child.once('close', resolve);
      });
      expect((await Promise.all([write(), write()])).sort()).toEqual([0, 1]);
      expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ scannedCount: 2, prunedCount: 1 });
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
