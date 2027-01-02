import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/audit-proof-batch-duplicates.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const agentLower = '0x' + 'ab'.repeat(32);
const agentUpper = '0x' + 'AB'.repeat(32);
const digestA = '0x' + '22'.repeat(32);
const digestB = '0x' + '44'.repeat(32);

const proof = (overrides: Record<string, unknown> = {}) => ({
  agentId: agentLower,
  stateHash: digestA,
  computationEpoch: '9007199254740993',
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
  ...overrides,
});

describe('audit-proof-batch-duplicates example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options with exit code 2', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/audit-proof-batch-duplicates\.cjs/);
    expect(help.stderr).toBe('');

    const unknown = run(['--unknown']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/^Usage: node examples\/audit-proof-batch-duplicates\.cjs/);

    const empty = run(['']);
    expect(empty.status).toBe(2);
    expect(empty.stdout).toBe('');
  });

  it('audits the built-in sample batch as clean', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    expect(report).toEqual({
      total: 2,
      valid: 2,
      invalid: [],
      duplicateDigests: [],
      duplicateAgentEpochs: [],
    });
  });

  it('reports duplicate item digests and case-insensitive agent epoch collisions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-duplicates-'));
    try {
      const file = join(dir, 'batch.json');
      writeFileSync(file, JSON.stringify({
        proofs: [
          proof(),
          proof({ agentId: agentUpper }),
          proof({ stateHash: digestB, zkProof: '0xabcd' }),
          proof({ computationEpoch: '9007199254740994' }),
        ],
      }));
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toBe('');
      const report = JSON.parse(result.stdout);
      expect(report.total).toBe(4);
      expect(report.valid).toBe(4);
      expect(report.invalid).toEqual([]);
      expect(report.duplicateDigests).toHaveLength(1);
      expect(report.duplicateDigests[0].indices).toEqual([0, 1]);
      expect(report.duplicateDigests[0].digest).toMatch(/^0x[0-9a-f]{64}$/);
      expect(report.duplicateAgentEpochs).toEqual([
        {
          agentId: agentLower,
          epoch: '9007199254740993',
          indices: [0, 1, 2],
        },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports invalid proof entries per index without aborting the batch', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-invalid-'));
    try {
      const file = join(dir, 'array.json');
      writeFileSync(file, JSON.stringify([
        proof(),
        proof({ computationEpoch: 9007199254740993 }),
        proof({ computationEpoch: '0' }),
        proof({ agentId: '0x1234' }),
        'not-an-object',
      ]));
      const result = run([file]);
      expect(result.status).toBe(1);
      const report = JSON.parse(result.stdout);
      expect(report.total).toBe(5);
      expect(report.valid).toBe(1);
      expect(report.invalid.map((entry: { index: number }) => entry.index)).toEqual([1, 2, 3, 4]);
      for (const entry of report.invalid) {
        expect(typeof entry.error).toBe('string');
        expect(entry.error.length).toBeGreaterThan(0);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns exit code 2 for unreadable or malformed batch files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-bad-file-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const badJson = run([malformed]);
      expect(badJson.status).toBe(2);
      expect(badJson.stderr).toContain('Unable to read proof batch');

      const wrongShape = join(dir, 'wrong-shape.json');
      writeFileSync(wrongShape, JSON.stringify({ items: [] }));
      const badShape = run([wrongShape]);
      expect(badShape.status).toBe(2);
      expect(badShape.stderr).toContain('Expected a JSON array of proofs');

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read proof batch');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
