import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function isIgnored(path: string): boolean {
  const result = spawnSync('git', ['check-ignore', '--quiet', path], { cwd: repoRoot });
  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`git check-ignore failed for ${path}: ${result.stderr.toString()}`);
  }
  return result.status === 0;
}

describe('local files ignored by git', () => {
  it.each(['preview.json', '.env.local'])('ignores the README-documented local file %s', (path) => {
    expect(isIgnored(path)).toBe(true);
  });
});
