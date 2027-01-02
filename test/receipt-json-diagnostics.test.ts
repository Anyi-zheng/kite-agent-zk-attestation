import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, it } from 'vitest';

beforeAll(() => {
  if (!existsSync('dist/index.js')) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
  }
});

it('reports invalid receipt JSON without echoing file contents or masking read errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kite-receipt-'));
  try {
    const file = join(dir, 'receipt.json');
    const run = () => spawnSync(process.execPath, [
      'examples/check-batch-receipt.cjs', file, '0x' + '00'.repeat(32),
    ], { encoding: 'utf8' });

    const missing = run();
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('ENOENT');

    writeFileSync(file, 'private-sample-value');
    const invalid = run();
    expect(invalid.status).toBe(1);
    expect(invalid.stdout).toBe('');
    expect(invalid.stderr.trim()).toBe('Receipt check failed: invalid receipt JSON');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
