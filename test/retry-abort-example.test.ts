import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runDemo } = require('../examples/retry-abort.cjs') as {
  runDemo: () => Promise<{
    preAborted: { attempts: number; reason: string };
    abortedDuringBackoff: { attempts: number; reason: string };
    abortedDuringOperation: { attempts: number; reason: string };
    completedWithActiveSignal: { attempts: number; result: string };
  }>;
};

const script = fileURLToPath(new URL('../examples/retry-abort.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('retry-abort example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected options', () => {
    for (const option of ['--help', '-h']) {
      const help = run([option]);
      expect(help.status).toBe(0);
      expect(help.stderr).toBe('');
      expect(help.stdout.trim()).toBe('Usage: node examples/retry-abort.cjs [-h | --help]');
    }
    for (const args of [['--unknown'], ['a', 'b']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/retry-abort\.cjs/);
    }
  });

  it('demonstrates pre-abort, backoff cancellation, in-flight abort and active retries', async () => {
    const expected = {
      preAborted: { attempts: 0, reason: 'cancelled before start' },
      abortedDuringBackoff: { attempts: 1, reason: 'cancelled during backoff' },
      abortedDuringOperation: { attempts: 1, reason: 'cancelled during operation' },
      completedWithActiveSignal: { attempts: 2, result: 'completed with active signal' },
    };

    await expect(runDemo()).resolves.toEqual(expected);

    const cli = run([]);
    expect(cli.status).toBe(0);
    expect(cli.stderr).toBe('');
    expect(JSON.parse(cli.stdout)).toEqual(expected);
  });
});
