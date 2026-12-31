import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree } from '../src/index.js';

const require = createRequire(import.meta.url);
const { computeTreeStats, parseActionsDocument } = require('../examples/state-tree-stats.cjs');
const script = fileURLToPath(new URL('../examples/state-tree-stats.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const digest = (byte: string) => `0x${byte.repeat(32)}` as const;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('state-tree stats example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('validates and snapshots action documents', () => {
    const source = [digest('11'), digest('22')];
    const parsed = parseActionsDocument(source);
    expect(parsed).toEqual(source);
    expect(parsed).not.toBe(source);
    expect(parseActionsDocument({ actions: source })).toEqual(source);
    expect(() => parseActionsDocument({})).toThrow(/actions array/);
    expect(() => parseActionsDocument([`0x${'1'.repeat(63)}`])).toThrow(/index 0/);
    const sparse: unknown[] = [];
    sparse[1] = digest('11');
    expect(() => parseActionsDocument(sparse)).toThrow(/index 0/);
  });

  it('reports leaf counts, case-insensitive duplicates, root, and verified paths', () => {
    const actions = [digest('11'), digest('22'), digest('11'), digest('33')];
    const tree = new AgentStateTree(actions);
    expect(computeTreeStats(actions)).toEqual({
      leafCount: 4,
      uniqueLeafCount: 3,
      duplicateIndexes: [2],
      height: 2,
      root: tree.getRoot(),
      maxInclusionPathLength: 2,
      allPathsVerified: true,
    });

    const mixedCase = [`0x${'AA'.repeat(32)}`, `0x${'aa'.repeat(32)}`];
    expect(computeTreeStats(mixedCase)).toMatchObject({
      leafCount: 2,
      uniqueLeafCount: 1,
      duplicateIndexes: [1],
      height: 1,
      maxInclusionPathLength: 1,
      allPathsVerified: true,
    });
  });

  it('supports an empty tree without reporting a broken path', () => {
    expect(computeTreeStats([])).toEqual({
      leafCount: 0,
      uniqueLeafCount: 0,
      duplicateIndexes: [],
      height: 0,
      root: `0x${'0'.repeat(64)}`,
      maxInclusionPathLength: 0,
      allPathsVerified: true,
    });
  });

  it('prints JSON stats for the built-in sample', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const actions = ['11', '22', '33', '11', '44'].map(digest);
    const tree = new AgentStateTree(actions);
    expect(JSON.parse(result.stdout)).toEqual({
      leafCount: 5,
      uniqueLeafCount: 4,
      duplicateIndexes: [3],
      height: 3,
      root: tree.getRoot(),
      maxInclusionPathLength: 3,
      allPathsVerified: true,
    });
  });

  it('prints usage for help and rejects malformed arguments or files', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/state-tree-stats\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/state-tree-stats\.cjs/);
      expect(bad.stdout).toBe('');
    }

    const dir = mkdtempSync(join(tmpdir(), 'kite-tree-stats-'));
    try {
      const validFile = join(dir, 'actions.json');
      writeFileSync(validFile, JSON.stringify({ actions: [digest('11'), digest('22')] }));
      const valid = run([validFile]);
      expect(valid.status).toBe(0);
      expect(JSON.parse(valid.stdout)).toMatchObject({ leafCount: 2, uniqueLeafCount: 2, height: 1 });

      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run([malformedFile]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read actions file');

      const invalidFile = join(dir, 'invalid.json');
      writeFileSync(invalidFile, JSON.stringify(['0x1234']));
      const invalid = run([invalidFile]);
      expect(invalid.status).toBe(2);
      expect(invalid.stderr).toContain('Invalid actions: action at index 0');

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read actions file');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
