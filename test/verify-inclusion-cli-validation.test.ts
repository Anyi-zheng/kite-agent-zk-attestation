import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/verify-inclusion.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('verify-inclusion example CLI validation', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('accepts the -h alias and rejects extra arguments with usage on stderr', () => {
    const shortHelp = run(['-h']);
    expect(shortHelp.status).toBe(0);
    expect(shortHelp.stdout).toMatch(/^Usage: node examples\/verify-inclusion\.cjs/);
    expect(shortHelp.stderr).toBe('');

    const extra = run(['one.json', 'two.json']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/verify-inclusion\.cjs/);
  });

  it('reports unreadable files and malformed JSON as input errors with exit code 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-validation-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read disclosure');

      for (const [name, content] of [
        ['null.json', 'null'],
        ['array.json', '[]'],
        ['number.json', '42'],
        ['string.json', '"disclosure"'],
      ] as const) {
        const file = join(dir, name);
        writeFileSync(file, content);
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain('Malformed disclosure: expected a JSON object');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 when a disclosure object does not match the trusted root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-validation-'));
    try {
      const file = join(dir, 'mismatch.json');
      writeFileSync(file, JSON.stringify({
        action: '0x' + '11'.repeat(32),
        path: [],
        root: '0x' + '22'.repeat(32),
      }));
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Disclosure does not match trusted root');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
