import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/diff-state-trees.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const leaf = (byte: string) => `0x${byte.repeat(32)}` as const;

describe('diff-state-trees example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const built = spawnSync(npm, ['run', 'build'], { cwd: repoRoot, encoding: 'utf8' });
      expect(built.status, built.stderr).toBe(0);
    }
  });

  it('prints usage for help and rejects malformed argument lists', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/diff-state-trees\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['only-one.json'], [''], ['a.json', '--help']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/diff-state-trees\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('reports the built-in sample diff with roots from AgentStateTree', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const before = new AgentStateTree([leaf('11'), leaf('22'), leaf('33')]);
    const after = new AgentStateTree([leaf('11'), leaf('22'), leaf('44'), leaf('55')]);
    expect(report).toEqual({
      beforeRoot: before.getRoot(),
      afterRoot: after.getRoot(),
      identical: false,
      updated: [{ index: 2, before: leaf('33'), after: leaf('44') }],
      added: [{ index: 3, leaf: leaf('55') }],
      removed: [],
    });
  });

  it('diffs leaf arrays from files, normalizing hex case and handling shorter trees', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-tree-diff-'));
    try {
      const beforeFile = join(dir, 'before.json');
      const afterFile = join(dir, 'after.json');
      writeFileSync(beforeFile, JSON.stringify([leaf('aa'), leaf('bb'), leaf('cc')]));
      writeFileSync(afterFile, JSON.stringify([leaf('AA'), leaf('dd')]));
      const changed = run([beforeFile, afterFile]);
      expect(changed.status).toBe(0);
      expect(changed.stderr).toBe('');
      const report = JSON.parse(changed.stdout);
      expect(report.identical).toBe(false);
      expect(report.updated).toEqual([{ index: 1, before: leaf('bb'), after: leaf('dd') }]);
      expect(report.removed).toEqual([{ index: 2, leaf: leaf('cc') }]);
      expect(report.added).toEqual([]);

      const same = run([beforeFile, beforeFile]);
      expect(same.status).toBe(0);
      expect(JSON.parse(same.stdout)).toMatchObject({
        identical: true,
        updated: [],
        added: [],
        removed: [],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 for unreadable, non-array, or invalid leaf input files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-tree-diff-bad-'));
    try {
      const valid = join(dir, 'valid.json');
      writeFileSync(valid, JSON.stringify([leaf('11')]));
      const nonArray = join(dir, 'object.json');
      writeFileSync(nonArray, JSON.stringify({ leaves: [leaf('11')] }));
      const badLeaf = join(dir, 'bad-leaf.json');
      writeFileSync(badLeaf, JSON.stringify([leaf('11'), '0x1234']));
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');

      for (const bad of [nonArray, badLeaf, malformed, join(dir, 'missing.json')]) {
        const result = run([valid, bad]);
        expect(result.status).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).not.toBe('');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
