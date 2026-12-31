import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPathAtIndex } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/generate-indexed-inclusion-proof.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('generate-indexed-inclusion-proof example CLI', () => {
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
    expect(help.stdout).toMatch(/^Usage: node examples\/generate-indexed-inclusion-proof\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['leaves.json'], ['leaves.json', '-1'], ['leaves.json', '1.5'], ['leaves.json', '1e1'], ['leaves.json', '0', 'extra']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/generate-indexed-inclusion-proof\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('prints a verified indexed disclosure for the built-in sample', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
    const disclosure = JSON.parse(result.stdout);
    expect(disclosure).toEqual({
      action: actions[2],
      path: tree.getInclusionPath(2),
      root: tree.getRoot(),
      index: 2,
      leafCount: 5,
    });
    expect(verifyInclusionPathAtIndex(
      disclosure.action,
      disclosure.path,
      disclosure.root,
      disclosure.index,
      disclosure.leafCount
    )).toBe(true);
    expect(verifyInclusionPathAtIndex(
      disclosure.action,
      disclosure.path,
      disclosure.root,
      (disclosure.index + 1) % disclosure.leafCount,
      disclosure.leafCount
    )).toBe(false);
  });

  it('generates verifiable indexed disclosures for every leaf in a JSON array', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-indexed-proof-'));
    try {
      const leavesFile = join(dir, 'leaves.json');
      writeFileSync(leavesFile, JSON.stringify(actions));
      const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
      for (let index = 0; index < actions.length; index++) {
        const result = run([leavesFile, String(index)]);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        const disclosure = JSON.parse(result.stdout);
        expect(disclosure).toEqual({
          action: actions[index],
          path: tree.getInclusionPath(index),
          root: tree.getRoot(),
          index,
          leafCount: actions.length,
        });
        expect(verifyInclusionPathAtIndex(
          disclosure.action,
          disclosure.path,
          disclosure.root,
          disclosure.index,
          disclosure.leafCount
        )).toBe(true);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects malformed leaves and out-of-range indices with exit code 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-indexed-proof-'));
    try {
      const leavesFile = join(dir, 'leaves.json');
      writeFileSync(leavesFile, JSON.stringify(actions));

      const outOfRange = run([leavesFile, '5']);
      expect(outOfRange.status).toBe(1);
      expect(outOfRange.stderr).toMatch(/^Unable to generate indexed disclosure: Leaf index outside the state tree/);
      expect(outOfRange.stdout).toBe('');

      const badJson = join(dir, 'bad.json');
      writeFileSync(badJson, '{');
      const parseError = run([badJson, '0']);
      expect(parseError.status).toBe(1);
      expect(parseError.stderr).toMatch(/^Unable to generate indexed disclosure:/);
      expect(parseError.stdout).toBe('');

      const nonArray = join(dir, 'object.json');
      writeFileSync(nonArray, JSON.stringify({ leaves: actions }));
      const nonArrayResult = run([nonArray, '0']);
      expect(nonArrayResult.status).toBe(1);
      expect(nonArrayResult.stderr).toMatch(/Leaves JSON must be an array of 32-byte action digests/);
      expect(nonArrayResult.stdout).toBe('');

      const badLeaf = join(dir, 'bad-leaf.json');
      writeFileSync(badLeaf, JSON.stringify([actions[0], '0x1234']));
      const badLeafResult = run([badLeaf, '0']);
      expect(badLeafResult.status).toBe(1);
      expect(badLeafResult.stderr).toMatch(/^Unable to generate indexed disclosure:/);
      expect(badLeafResult.stdout).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
