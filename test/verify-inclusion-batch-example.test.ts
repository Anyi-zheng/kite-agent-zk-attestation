import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-inclusion-batch.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as const);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeBatch(dir: string, name: string, batch: unknown): string {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(batch));
  return file;
}

describe('verify-inclusion-batch example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options and extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/verify-inclusion-batch\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/verify-inclusion-batch\.cjs/);

    const extra = run(['a.json', 'b.json']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/verify-inclusion-batch\.cjs/);
  });

  it('verifies the built-in sample tree and reports the shared root', () => {
    const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(`Root: ${tree.getRoot()}`);
    expect(result.stdout).toContain(`[0] verified: ${actions[0]}`);
    expect(result.stdout).toContain(`[4] verified: ${actions[4]}`);
    expect(result.stdout).toContain('Verified 5/5 disclosures');
  });

  it('reports a mixed batch, exits 1 on a tampered disclosure, and accepts case-insensitive input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-batch-'));
    try {
      const tree = new AgentStateTree(actions as unknown as `0x${string}`[]);
      const root = tree.getRoot();
      const validBatch = writeBatch(dir, 'valid.json', {
        root,
        disclosures: [
          { action: actions[2].toUpperCase().replace('0X', '0x'), path: tree.getInclusionPath(2) },
          { action: actions[4], path: tree.getInclusionPath(4) },
        ],
      });
      const valid = run([validBatch]);
      expect(valid.status).toBe(0);
      expect(valid.stderr).toBe('');
      expect(valid.stdout).toContain(`Root: ${root}`);
      expect(valid.stdout).toContain('Verified 2/2 disclosures');

      const tamperedBatch = writeBatch(dir, 'tampered.json', {
        root,
        disclosures: [
          { action: actions[2], path: tree.getInclusionPath(2) },
          { action: actions[3], path: tree.getInclusionPath(2) },
        ],
      });
      const tampered = run([tamperedBatch]);
      expect(tampered.status).toBe(1);
      expect(tampered.stderr).toBe('');
      expect(tampered.stdout).toContain(`[0] verified: ${actions[2]}`);
      expect(tampered.stdout).toContain(`[1] FAILED: ${actions[3]}`);
      expect(tampered.stdout).toContain('Verified 1/2 disclosures');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 for unreadable, malformed, and invalid-shape batches without printing a report', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-inclusion-batch-invalid-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stdout).toBe('');
      expect(missing.stderr).toMatch(/^Unable to read disclosures:/);

      const invalidJson = join(dir, 'invalid.json');
      writeFileSync(invalidJson, '{not json');
      const malformed = run([invalidJson]);
      expect(malformed.status).toBe(2);
      expect(malformed.stdout).toBe('');
      expect(malformed.stderr).toMatch(/^Unable to read disclosures:/);

      const validRoot = `0x${'00'.repeat(32)}`;
      const invalidBatches = [
        [],
        { root: '0x1234', disclosures: [{ action: actions[0], path: [] }] },
        { root: validRoot, disclosures: [] },
        { root: validRoot, disclosures: [null] },
        { root: validRoot, disclosures: [{ action: '0x12', path: [] }] },
        { root: validRoot, disclosures: [{ action: actions[0], path: 'not-an-array' }] },
      ];
      for (const [index, batch] of invalidBatches.entries()) {
        const result = run([writeBatch(dir, `bad-${index}.json`, batch)]);
        expect(result.status).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/^Invalid disclosures:/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
