import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, verifyInclusionPath } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-inclusion.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('verify-inclusion example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      // Launch the local compiler with Node. Windows cannot execute npm.cmd
      // directly through execFileSync without a command shell.
      const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc');
      execFileSync(process.execPath, [compiler, '-p', 'tsconfig.json'], {
        cwd: repoRoot,
        stdio: 'inherit',
      });
    }
  });

  it('prints usage for help and rejects unknown options without running', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/verify-inclusion\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/verify-inclusion\.cjs/);
  });

  it('verifies the built-in sample disclosure paths and rejects a tampered action', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
    expect(result.stdout).toContain(`Sample root: ${tree.getRoot()}`);
    expect(result.stdout).toContain('Verified 5 inclusion paths');
    expect(result.stdout).toContain('Tampered action rejected');
  });

  it('verifies a disclosure file and exits 1 when the action or root is tampered', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-'));
    try {
      const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
      const root = tree.getRoot();
      const disclosure = {
        action: actions[2],
        path: tree.getInclusionPath(2),
        root,
      };
      const validFile = join(dir, 'valid.json');
      writeFileSync(validFile, JSON.stringify(disclosure));
      const valid = run([validFile]);
      expect(valid.status).toBe(0);
      expect(valid.stdout).toContain('Verified inclusion disclosure');
      expect(verifyInclusionPath(actions[2], tree.getInclusionPath(2), root)).toBe(true);

      const tamperedFile = join(dir, 'tampered.json');
      writeFileSync(tamperedFile, JSON.stringify({ ...disclosure, action: actions[3] }));
      const tampered = run([tamperedFile]);
      expect(tampered.status).toBe(1);
      expect(tampered.stderr).toContain('Disclosure does not match trusted root');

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
