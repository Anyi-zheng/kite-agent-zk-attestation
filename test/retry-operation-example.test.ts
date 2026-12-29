import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/retry-operation.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('retry-operation example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it.each(['-h', '--help'])('prints usage for %s without running an operation', (flag) => {
    const result = run([flag]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Usage: node examples\/retry-operation\.cjs/);
    expect(result.stderr).toBe('');
  });

  it.each([
    ['unknown flag', ['--bogus'], /Unknown argument "--bogus"/],
    ['duplicate flag', ['--max-retries', '1', '--max-retries', '2'], /Duplicate option "--max-retries"/],
    ['missing value', ['--max-retries'], /Missing value for --max-retries/],
    ['negative count', ['--max-retries', '-1'], /non-negative integer/],
    ['fractional count', ['--base-delay-ms', '1.5'], /non-negative integer/],
    ['unsafe count', ['--max-delay-ms', '9007199254740992'], /safe integer/],
  ])('rejects %s with exit code 2', (_label, args, message) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(message);
    expect(result.stderr).toContain('Usage: node examples/retry-operation.cjs');
  });

  it('retries transient failures until the operation succeeds', () => {
    const result = run([
      '--fail-attempts', '2',
      '--max-retries', '3',
      '--base-delay-ms', '0',
      '--max-delay-ms', '0',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('completed after 3 attempt(s)\n');
    expect(result.stderr).toBe('');
  });

  it('succeeds on the first attempt when fail-attempts is zero', () => {
    const result = run(['--fail-attempts', '0', '--max-retries', '0']);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('completed after 1 attempt(s)\n');
    expect(result.stderr).toBe('');
  });

  it('reports the final operation error after the retry budget is exhausted', () => {
    const result = run([
      '--fail-attempts', '3',
      '--max-retries', '1',
      '--base-delay-ms', '0',
      '--max-delay-ms', '0',
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('Retry example failed: transient failure 2\n');
  });
});
