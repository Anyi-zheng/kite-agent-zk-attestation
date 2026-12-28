import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPath } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/duplicate-actions.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const duplicateAction = `0x${'11'.repeat(32)}` as const;
const otherAction = `0x${'22'.repeat(32)}` as const;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('duplicate action inclusion example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/duplicate-actions\.cjs/);
    expect(help.stderr).toBe('');

    const extra = run(['--unexpected']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/duplicate-actions\.cjs/);
    expect(extra.stdout).toBe('');
  });

  it('verifies both duplicate occurrences through distinct paths to one root', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const tree = new AgentStateTree([duplicateAction, duplicateAction, otherAction]);
    const root = tree.getRoot();
    const firstPath = tree.getInclusionPath(0);
    const secondPath = tree.getInclusionPath(1);
    expect(verifyInclusionPath(duplicateAction, firstPath, root)).toBe(true);
    expect(verifyInclusionPath(duplicateAction, secondPath, root)).toBe(true);
    expect(secondPath).not.toEqual(firstPath);
    expect(root).not.toBe(new AgentStateTree([duplicateAction]).getRoot());

    const formatPath = (path: typeof firstPath) =>
      path.map((step) => `${step.position}:${step.hash}`).join(' > ');
    expect(result.stdout).toContain(`Duplicate action root: ${root}`);
    expect(result.stdout).toContain(`Occurrence 0 path: ${formatPath(firstPath)}`);
    expect(result.stdout).toContain(`Occurrence 1 path: ${formatPath(secondPath)}`);
    expect(result.stdout).toContain('Verified 2 independent inclusion paths for one duplicate action');
    expect(result.stdout).toContain('Single-occurrence root differs from duplicated root');
  });
});
