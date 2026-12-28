import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/pruner-capacity.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('pruner capacity example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const args of [['-h'], ['--help']]) {
      const result = run(args);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('Usage: node examples/pruner-capacity.cjs [-h | --help]\n');
      expect(result.stderr).toBe('');
    }

    for (const args of [['extra'], ['--help', 'extra']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/pruner-capacity\.cjs/);
    }
  });

  it('shows timestamp eviction and FIFO tie-breaking within the capacity bound', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      capacity: 2,
      steps: [
        { recordedEpoch: '1', retainedEpochs: ['1'] },
        { recordedEpoch: '2', retainedEpochs: ['1', '2'] },
        { recordedEpoch: '3', retainedEpochs: ['1', '3'] },
        { recordedEpoch: '4', retainedEpochs: ['1', '4'] },
      ],
    });
  });
});
