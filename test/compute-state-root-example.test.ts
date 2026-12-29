import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPath, type Hex } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/compute-state-root.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const action = (byte: string): Hex => `0x${byte.repeat(32)}` as Hex;
const sampleActions = ['11', '22', '33', '44', '55'].map(action);

function run(args: string[], cwd?: string) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

function writeActions(dir: string, contents: unknown): string {
  const file = join(dir, 'actions.json');
  writeFileSync(file, JSON.stringify(contents), 'utf8');
  return file;
}

describe('compute-state-root example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/compute-state-root\.cjs/);
    expect(help.stderr).toBe('');
    expect(run(['-h']).status).toBe(0);

    for (const args of [['--unknown'], ['one.json', 'two.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/compute-state-root\.cjs/);
    }
  });

  it('computes the root and verified inclusion paths for the sample tree', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const tree = new AgentStateTree(sampleActions);
    const output = JSON.parse(result.stdout);
    expect(output.root).toBe(tree.getRoot());
    expect(output.leafCount).toBe(5);
    expect(output.inclusionPaths).toEqual(sampleActions.map((_, index) => ({
      index,
      path: tree.getInclusionPath(index),
    })));
    for (const { index, path } of output.inclusionPaths) {
      expect(verifyInclusionPath(sampleActions[index], path, output.root)).toBe(true);
    }
  });

  it('reads ordered action digests from a JSON file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-state-root-'));
    try {
      const actions = [action('aa'), action('aa'), action('bb')];
      const file = writeActions(dir, actions);
      const result = run([file], dir);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const tree = new AgentStateTree(actions);
      const output = JSON.parse(result.stdout);
      expect(output.root).toBe(tree.getRoot());
      expect(output.leafCount).toBe(3);
      expect(output.inclusionPaths.map(({ path }: { path: unknown }) => path)).toEqual(
        actions.map((_, index) => tree.getInclusionPath(index)),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['empty list', [], /non-empty JSON array/],
    ['non-array', { actions: [action('11')] }, /non-empty JSON array/],
    ['malformed digest', ['0x1234'], /action at index 0 must be a 32-byte hex string/],
    ['non-string digest', [42], /action at index 0 must be a 32-byte hex string/],
  ])('exits 1 for %s action input', (_label, contents, pattern) => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-state-root-'));
    try {
      const result = run([writeActions(dir, contents)], dir);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Unable to compute state root: /);
      expect(result.stderr).toMatch(pattern);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 when the actions file cannot be read as JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-state-root-'));
    try {
      const file = join(dir, 'actions.json');
      writeFileSync(file, '{', 'utf8');
      const malformed = run([file], dir);
      expect(malformed.status).toBe(2);
      expect(malformed.stdout).toBe('');
      expect(malformed.stderr).toMatch(/^Unable to read actions: /);

      const missing = run([join(dir, 'missing.json')], dir);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/^Unable to read actions: /);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
