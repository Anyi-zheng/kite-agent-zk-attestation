import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/check-retry-options.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withJsonFile(content: string, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-retry-options-'));
  try {
    const file = join(dir, 'options.json');
    writeFileSync(file, content);
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('check retry options example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/check-retry-options\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['first.json', 'second.json'], ['']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/check-retry-options\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('prints the normalized sample options and capped retry schedule', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      options: { maxRetries: 4, baseDelayMs: 150, maxDelayMs: 1000 },
      attemptSchedule: [
        { attempt: 1, delayCeilingMs: 300, maxJitteredDelayMs: 299 },
        { attempt: 2, delayCeilingMs: 600, maxJitteredDelayMs: 599 },
        { attempt: 3, delayCeilingMs: 1000, maxJitteredDelayMs: 999 },
        { attempt: 4, delayCeilingMs: 1000, maxJitteredDelayMs: 999 },
      ],
    });
  });

  it('fills omitted options with library defaults and supports zero retries', () => {
    const zeroRetries = run(['options.json']);
    expect(zeroRetries.status).toBe(2);

    withJsonFile('{"maxRetries":0}', (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        options: { maxRetries: 0, baseDelayMs: 200, maxDelayMs: 3000 },
        attemptSchedule: [],
      });
    });

    withJsonFile('{"baseDelayMs":0,"maxDelayMs":0}', (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        options: { maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0 },
        attemptSchedule: [
          { attempt: 1, delayCeilingMs: 0, maxJitteredDelayMs: 0 },
          { attempt: 2, delayCeilingMs: 0, maxJitteredDelayMs: 0 },
          { attempt: 3, delayCeilingMs: 0, maxJitteredDelayMs: 0 },
        ],
      });
    });
  });

  it('reports invalid options with the same bounds enforced by executeWithJitterRetry', async () => {
    const invalidConfigs = [
      { maxRetries: -1 },
      { maxRetries: 1.5 },
      { baseDelayMs: -1 },
      { maxDelayMs: '3000' },
      { unexpected: true },
    ];
    for (const config of invalidConfigs) {
      withJsonFile(JSON.stringify(config), (file) => {
        const result = run([file]);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/^Invalid retry options: /);
      });
    }

    await expect(executeWithJitterRetry(() => 'ok', { maxRetries: -1 })).rejects.toThrow('maxRetries');
    await expect(executeWithJitterRetry(() => 'ok', { maxRetries: 1.5 })).rejects.toThrow('maxRetries');
    await expect(executeWithJitterRetry(() => 'ok', { baseDelayMs: -1 })).rejects.toThrow('baseDelayMs');
    await expect(executeWithJitterRetry(() => 'ok', { maxDelayMs: '3000' as never })).rejects.toThrow('maxDelayMs');
    await expect(executeWithJitterRetry(() => 'ok', { maxRetries: 0 })).resolves.toBe('ok');
  });

  it('rejects unreadable files and malformed JSON before validating options', () => {
    const missing = run(['does-not-exist.json']);
    expect(missing.status).toBe(2);
    expect(missing.stdout).toBe('');
    expect(missing.stderr).toMatch(/^Unable to read retry options: /);

    withJsonFile('{not json', (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Unable to read retry options: /);
    });

    withJsonFile('[]', (file) => {
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('retry options must be a JSON object');
    });
  });
});
