import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPath } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/generate-inclusion-proof.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('generate-inclusion-proof example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments with exit code 2', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/generate-inclusion-proof\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['leaves.json'], ['leaves.json', '-1'], ['leaves.json', '1.5'], ['leaves.json', '1e1'], ['leaves.json', '0', 'extra']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/generate-inclusion-proof\.cjs/);
    }
  });

  it('prints a verified disclosure for the built-in sample tree', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
    const disclosure = JSON.parse(result.stdout);
    expect(disclosure).toEqual({
      action: actions[2],
      path: tree.getInclusionPath(2),
      root: tree.getRoot(),
    });
    expect(verifyInclusionPath(disclosure.action, disclosure.path, disclosure.root)).toBe(true);
  });

  it('generates verifiable disclosures for every leaf in a JSON leaf array', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-proof-'));
    try {
      const leavesFile = join(dir, 'leaves.json');
      writeFileSync(leavesFile, JSON.stringify(actions));
      const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
      for (let index = 0; index < actions.length; index++) {
        const result = run([leavesFile, String(index)]);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(JSON.parse(result.stdout)).toEqual({
          action: actions[index],
          path: tree.getInclusionPath(index),
          root: tree.getRoot(),
        });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 for unreadable JSON, non-array leaves, invalid digests, and out-of-range indices', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-proof-'));
    try {
      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run([malformedFile, '0']);
      expect(malformed.status).toBe(1);
      expect(malformed.stderr).toContain('Unable to generate disclosure:');

      const objectFile = join(dir, 'object.json');
      writeFileSync(objectFile, JSON.stringify({ leaves: actions }));
      const nonArray = run([objectFile, '0']);
      expect(nonArray.status).toBe(1);
      expect(nonArray.stderr).toContain('leaves JSON must be an array');

      const invalidLeafFile = join(dir, 'invalid-leaf.json');
      writeFileSync(invalidLeafFile, JSON.stringify([actions[0], '0x1234']));
      const invalidLeaf = run([invalidLeafFile, '0']);
      expect(invalidLeaf.status).toBe(1);
      expect(invalidLeaf.stderr).toContain('32-byte hex digests');

      const leavesFile = join(dir, 'leaves.json');
      writeFileSync(leavesFile, JSON.stringify(actions));
      const outOfRange = run([leavesFile, '5']);
      expect(outOfRange.status).toBe(1);
      expect(outOfRange.stderr).toContain('Leaf index outside the state tree');

      const emptyFile = join(dir, 'empty.json');
      writeFileSync(emptyFile, '[]');
      const empty = run([emptyFile, '0']);
      expect(empty.status).toBe(1);
      expect(empty.stderr).toContain('Leaf index outside the state tree');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
