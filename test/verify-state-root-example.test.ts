import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, type Hex } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-state-root.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const action = (byte: string): Hex => `0x${byte.repeat(32)}` as Hex;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('verify-state-root example CLI', () => {
  let dir: string;

  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
    dir = mkdtempSync(join(tmpdir(), 'kite-state-root-'));
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function writeActions(name: string, value: unknown) {
    const file = join(dir, name);
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  }

  it('prints usage for help and rejects malformed arguments with status 2', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/verify-state-root\.cjs/);
      expect(help.stderr).toBe('');
    }

    const validFile = writeActions('valid-args.json', [action('11')]);
    const root = new AgentStateTree([action('11')]).getRoot();
    for (const args of [
      ['--unknown'],
      [validFile],
      [validFile, root, 'extra'],
      ['-', root],
      [validFile, '--help'],
    ]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/verify-state-root\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('verifies the built-in sample tree and reports every inclusion path check', () => {
    const result = run([]);
    const sample = ['11', '22', '33', '44', '55'].map(action);
    const expectedRoot = new AgentStateTree(sample).getRoot();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      `State root verified: ${expectedRoot}\nVerified 5 inclusion paths\n`
    );
  });

  it('accepts a matching root from a JSON file regardless of hex casing', () => {
    const actions = [action('aa'), action('AA'), action('bb')];
    const file = writeActions('actions.json', actions);
    const computed = new AgentStateTree(actions).getRoot();
    const expected = `0x${computed.slice(2).toUpperCase()}`;

    const match = run([file, expected]);
    expect(match.status).toBe(0);
    expect(match.stderr).toBe('');
    expect(match.stdout).toBe(`State root verified: ${computed}\nVerified 3 inclusion paths\n`);
  });

  it('verifies a single-leaf snapshot with its empty inclusion path', () => {
    const actions = [action('42')];
    const file = writeActions('single.json', actions);
    const root = new AgentStateTree(actions).getRoot();

    const result = run([file, root]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Verified 1 inclusion paths');
  });

  it('exits 1 with both roots when the trusted root does not match', () => {
    const actions = [action('11'), action('22')];
    const file = writeActions('mismatch.json', actions);
    const computed = new AgentStateTree(actions).getRoot();
    const expected = action('ff');

    const mismatch = run([file, expected]);
    expect(mismatch.status).toBe(1);
    expect(mismatch.stdout).toBe('');
    expect(mismatch.stderr).toBe(
      `State root mismatch: expected ${expected}, computed ${computed}\n`
    );
  });

  it('exits 2 on unreadable files, invalid JSON, invalid actions, or invalid roots', () => {
    const validFile = writeActions('valid.json', [action('11')]);
    const root = new AgentStateTree([action('11')]).getRoot();

    const missing = run([join(dir, 'missing.json'), root]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toMatch(/^State root check failed: Unable to read actions file:/);

    for (const [name, value, pattern] of [
      ['syntax.json', '{', /^State root check failed: Invalid actions JSON:/],
      ['object.json', { actions: [action('11')] }, /non-empty JSON array/],
      ['empty.json', [], /non-empty JSON array/],
      ['bad-hex.json', [action('11'), '0x1234'], /action at index 1 must be a 32-byte hex string/],
      ['non-string.json', [null], /action at index 0 must be a 32-byte hex string/],
    ] as const) {
      const file = writeActions(name, value);
      const invalid = run([file, root]);
      expect(invalid.status).toBe(2);
      expect(invalid.stdout).toBe('');
      expect(invalid.stderr).toMatch(pattern);
    }

    for (const badRoot of ['0x1234', action('11') + '00', 'not-a-root']) {
      const invalidRoot = run([validFile, badRoot]);
      expect(invalidRoot.status).toBe(2);
      expect(invalidRoot.stdout).toBe('');
      expect(invalidRoot.stderr).toMatch(
        /^State root check failed: expected root must be a 32-byte hex string/
      );
    }
  });
});
