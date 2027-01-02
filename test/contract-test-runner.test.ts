import { afterEach, describe, expect, it } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const roots: string[] = [];
const source = fileURLToPath(new URL('../scripts/run-contract-tests.mjs', import.meta.url));

afterEach(() => {
  for (const root of roots.splice(0)) {
    // 只清理本测试新建的临时目录；删除前校验绝对父路径和专属前缀。
    expect(dirname(root)).toBe(resolve(tmpdir()));
    expect(basename(root).startsWith('kite-contract-runner-')).toBe(true);
    rmSync(root, { recursive: true, force: true });
  }
});

function fixture(
  files: Record<string, string>,
  args: string[] = [],
  { createDirectory = true }: { createDirectory?: boolean } = {}
) {
  const root = mkdtempSync(join(resolve(tmpdir()), 'kite-contract-runner-'));
  roots.push(root);
  mkdirSync(join(root, 'scripts'));
  if (createDirectory) mkdirSync(join(root, 'test-contracts'));
  copyFileSync(source, join(root, 'scripts/run-contract-tests.mjs'));
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(join(root, 'test-contracts', name), contents);
  }
  return spawnSync(process.execPath, [join(root, 'scripts/run-contract-tests.mjs'), ...args], {
    cwd: root, encoding: 'utf8',
  });
}

describe('portable EVM test entry point', () => {
  it('discovers every EVM file including filenames containing spaces', () => {
    const result = fixture({
      'first.evm.mjs': "import test from 'node:test'; test('first contract', () => {});",
      'second contract.evm.mjs': "import test from 'node:test'; test('second contract', () => {});",
      'README.md': 'This is not executable JavaScript.',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('first contract');
    expect(result.stdout).toContain('second contract');
  });

  it('propagates a failing test to the caller', () => {
    const result = fixture({ 'failure.evm.mjs': "import test from 'node:test'; test('failure', () => { throw new Error('fixture failure'); });" });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('fixture failure');
  });

  it('fails instead of silently succeeding when no EVM files are present', () => {
    const result = fixture({ 'README.md': 'No EVM tests here.' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No EVM contract test files found.');
  });

  it('reports an unreadable test directory instead of throwing an uncaught error', () => {
    const result = fixture({}, [], { createDirectory: false });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unable to read contract test directory:');
    expect(result.stderr).not.toContain('Uncaught');
  });

  it('forwards Node test options before the explicit file paths', () => {
    const result = fixture({
      'filtered.evm.mjs': "import test from 'node:test'; test('selected', () => {}); test('excluded', () => { throw new Error('must be filtered out'); });",
    }, ['--test-name-pattern=selected']);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('must be filtered out');
  });
});
