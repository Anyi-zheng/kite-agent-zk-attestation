import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const distEntry = join(repoRoot, 'dist', 'index.js');
const waitBuffer = new Int32Array(new SharedArrayBuffer(4));

/** Build dist/ once for example CLI tests, letting an existing build finish first. */
export function ensureExampleBuild(): void {
  if (existsSync(distEntry)) return;
  // Another example test may already be building dist/; wait briefly for it to appear.
  for (let i = 0; i < 60 && !existsSync(distEntry); i++) {
    Atomics.wait(waitBuffer, 0, 0, 50);
  }
  if (existsSync(distEntry)) return;
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
    cwd: repoRoot,
    stdio: 'ignore',
  });
}
