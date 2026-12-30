import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPath } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/append-state-tree.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const initial = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('append-state-tree example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options or extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/append-state-tree\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['0x' + '44'.repeat(32), 'extra']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/append-state-tree\.cjs/);
    }
  });

  it('rejects malformed action digests before building a tree', () => {
    for (const digest of ['0x1234', '44'.repeat(32), '0x' + '44'.repeat(31)]) {
      const result = run([digest]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        'Invalid action digest: expected 0x followed by 64 hex characters\n'
      );
    }
  });

  it('appends the default sample action and reports the root and path changes', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const appended = '0x' + '44'.repeat(32);

    const oldTree = new AgentStateTree(initial);
    const newTree = new AgentStateTree(initial);
    newTree.insertActionLeaf(appended);
    expect(report).toEqual({
      beforeRoot: oldTree.getRoot(),
      afterRoot: newTree.getRoot(),
      leafCount: 4,
      appended,
      oldPathStillValid: verifyInclusionPath(initial[0], oldTree.getInclusionPath(0), newTree.getRoot()),
      newPathValid: verifyInclusionPath(initial[0], newTree.getInclusionPath(0), newTree.getRoot()),
    });
    expect(report.beforeRoot).not.toBe(report.afterRoot);
    expect(report.oldPathStillValid).toBe(false);
    expect(report.newPathValid).toBe(true);
  });

  it('accepts a custom 32-byte action digest', () => {
    const appended = '0x' + 'ab'.repeat(32);
    const result = run([appended]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const expected = new AgentStateTree([...initial, appended]);
    expect(report.appended).toBe(appended);
    expect(report.leafCount).toBe(4);
    expect(report.afterRoot).toBe(expected.getRoot());
    expect(report.newPathValid).toBe(true);
  });
});
