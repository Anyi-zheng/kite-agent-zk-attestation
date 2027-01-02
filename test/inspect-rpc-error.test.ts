import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

beforeAll(() => {
  if (!existsSync(fileURLToPath(new URL('../dist/index.js', import.meta.url)))) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: root });
  }
});

it('does not print custom RPC credentials or provider details on HTTP failure', () => {
  const mock = "globalThis.fetch = async () => new Response('provider-detail', {status: 401})";
  const result = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(mock),
    'examples/inspect-testnet.cjs', '--rpc-url', 'https://mock.invalid/path-key?token=query-key',
  ], { cwd: root, encoding: 'utf8', timeout: 5000 });

  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).not.toMatch(/mock\.invalid|path-key|query-key|provider-detail|Request body/);
  expect(result.stderr).toContain('HTTP 401');
});
