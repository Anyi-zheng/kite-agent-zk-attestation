import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { concatHex, keccak256, type Hex } from 'viem';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree, type MerkleStep } from '../src/state-tree.js';

const script = fileURLToPath(new URL('../examples/trace-inclusion-path.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as Hex);

function leafHash(action: Hex): Hex {
  return keccak256(concatHex(['0x00', action]));
}

function pairHash(left: Hex, right: Hex): Hex {
  return keccak256(concatHex(['0x01', left, right]));
}

function sampleDisclosure() {
  const tree = new AgentStateTree(actions);
  return { action: actions[2], path: tree.getInclusionPath(2), root: tree.getRoot() };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeDisclosure(dir: string, name: string, value: unknown): string {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

describe('trace-inclusion-path example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options, empty paths, and extra arguments', () => {
    for (const args of [['-h'], ['--help']]) {
      const result = run(args);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^Usage: node examples\/trace-inclusion-path\.cjs/);
      expect(result.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['one.json', 'two.json']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/trace-inclusion-path\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('traces the built-in sample tree through every intermediate node', () => {
    const result = run([]);
    const disclosure = sampleDisclosure();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const steps = disclosure.path.map((step, index) =>
      `Step ${index + 1} (${step.position}): ${step.hash} ->`);
    for (const line of [
      `Action: ${disclosure.action}`,
      `Leaf hash: ${leafHash(disclosure.action)}`,
      ...steps,
      `Computed root: ${disclosure.root}`,
      `Trusted root:  ${disclosure.root}`,
      'Root matches trusted root',
    ]) {
      expect(result.stdout).toContain(line);
    }
  });

  it('recomputes each disclosure step and confirms a matching trusted root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-trace-'));
    try {
      const disclosure = sampleDisclosure();
      const file = writeDisclosure(dir, 'valid.json', disclosure);
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      let node: Hex = leafHash(disclosure.action);
      const expectedLines = [
        `Action: ${disclosure.action}`,
        `Leaf hash: ${node}`,
      ];
      disclosure.path.forEach((step: MerkleStep, index: number) => {
        node = step.position === 'left'
          ? pairHash(step.hash, node)
          : pairHash(node, step.hash);
        expectedLines.push(`Step ${index + 1} (${step.position}): ${step.hash} -> ${node}`);
      });
      expectedLines.push(`Computed root: ${node}`, `Trusted root:  ${disclosure.root}`, 'Root matches trusted root');
      expect(node).toBe(disclosure.root);
      expect(result.stdout.trim().split('\n')).toEqual(expectedLines);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 and reports the mismatch when the trusted root or a path step differs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-trace-'));
    try {
      const disclosure = sampleDisclosure();
      const wrongRoot = writeDisclosure(dir, 'wrong-root.json', {
        ...disclosure,
        root: `0x${'ff'.repeat(32)}`,
      });
      const rootResult = run([wrongRoot]);
      expect(rootResult.status).toBe(1);
      expect(rootResult.stderr).toBe('');
      expect(rootResult.stdout).toContain(`Computed root: ${disclosure.root}`);
      expect(rootResult.stdout).toContain('Root mismatch');

      const path = disclosure.path.map((step, index) =>
        index === 0 ? { ...step, hash: `0x${'ee'.repeat(32)}` } : step);
      const wrongStep = writeDisclosure(dir, 'wrong-step.json', { ...disclosure, path });
      const stepResult = run([wrongStep]);
      expect(stepResult.status).toBe(1);
      expect(stepResult.stderr).toBe('');
      expect(stepResult.stdout).toContain('Root mismatch');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 for unreadable or structurally invalid disclosure files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-trace-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read disclosure:');

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json', 'utf8');
      expect(run([malformed]).status).toBe(2);

      const cases: Array<[string, unknown, RegExp]> = [
        ['array.json', [], /Disclosure must be a JSON object/],
        ['bad-action.json', { ...sampleDisclosure(), action: '0x12' }, /action must be a 32-byte hex digest/],
        ['bad-root.json', { ...sampleDisclosure(), root: 'nope' }, /root must be a 32-byte hex digest/],
        ['bad-path.json', { ...sampleDisclosure(), path: 'steps' }, /path must be an array/],
        ['bad-step.json', { ...sampleDisclosure(), path: [{ hash: `0x${'11'.repeat(32)}`, position: 'up' }] },
          /position must be "left" or "right"/],
        ['bad-step-hash.json', { ...sampleDisclosure(), path: [{ hash: '0x12', position: 'left' }] },
          /step 1 hash must be a 32-byte hex digest/],
        ['too-deep.json', { ...sampleDisclosure(), path: Array.from({ length: 257 }, () => ({
          hash: `0x${'11'.repeat(32)}`,
          position: 'left',
        })) }, /must not exceed 256 steps/],
      ];
      for (const [name, value, message] of cases) {
        const file = writeDisclosure(dir, name, value);
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(message);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
