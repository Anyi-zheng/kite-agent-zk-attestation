import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPathAtIndex } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-indexed-inclusion.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('verify-indexed-inclusion example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options without running', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/verify-indexed-inclusion\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/verify-indexed-inclusion\.cjs/);
  });

  it('verifies the built-in sample disclosures at their indices and rejects wrong indices', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
    expect(result.stdout).toContain(`Sample root: ${tree.getRoot()}`);
    expect(result.stdout).toContain('Verified 5 indexed inclusion paths');
    expect(result.stdout).toContain('Wrong-index claims rejected');
  });

  it('verifies an indexed disclosure file and exits 1 for a wrong index or root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-indexed-inclusion-'));
    try {
      const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
      const root = tree.getRoot();
      const disclosure = {
        action: actions[2],
        path: tree.getInclusionPath(2),
        root,
        index: 2,
        leafCount: 5,
      };
      const validFile = join(dir, 'valid.json');
      writeFileSync(validFile, JSON.stringify(disclosure));
      const valid = run([validFile]);
      expect(valid.status).toBe(0);
      expect(valid.stdout).toContain('Verified indexed inclusion disclosure');
      expect(
        verifyInclusionPathAtIndex(actions[2], tree.getInclusionPath(2), root, 2, 5)
      ).toBe(true);

      const wrongIndexFile = join(dir, 'wrong-index.json');
      writeFileSync(wrongIndexFile, JSON.stringify({ ...disclosure, index: 3 }));
      const wrongIndex = run([wrongIndexFile]);
      expect(wrongIndex.status).toBe(1);
      expect(wrongIndex.stderr).toContain('Indexed disclosure does not match trusted root');

      const wrongRootFile = join(dir, 'wrong-root.json');
      writeFileSync(wrongRootFile, JSON.stringify({ ...disclosure, root: actions[0] }));
      const wrongRoot = run([wrongRootFile]);
      expect(wrongRoot.status).toBe(1);
      expect(wrongRoot.stderr).toContain('Indexed disclosure does not match trusted root');

      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run([malformedFile]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read disclosure');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
