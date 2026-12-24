import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/preview-pruning.cjs', import.meta.url));

describe('archive preview CLI', () => {
  it.each([
    { args: ['--help'], status: 0 },
    { args: ['-h'], status: 0 },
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
