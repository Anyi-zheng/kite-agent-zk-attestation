import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/check-batch-summary.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentId = `0x${'aa'.repeat(32)}`;
const digest = `0x${'44'.repeat(32)}`;

const validSummary = {
  totalProcessed: 3,
  acceptedCount: 2,
  rejectedCount: 1,
  anchoredDigests: [digest, `0x${'55'.repeat(32)}`],
  rejections: [{ agentId, epoch: '1', reason: 'Epoch rollback or replay detected' }],
  perAgentLastAcceptedEpoch: { [agentId]: '2' },
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeTempSummary(dir: string, value: unknown, name = 'summary.json') {
  const file = join(dir, name);
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return file;
}

describe('check-batch-summary example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      const build = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      if (build.status !== 0) {
        throw new Error(`Unable to build dist for example CLI: ${build.stderr || build.stdout}`);
      }
    }
  });

  it('prints usage for help and rejects unknown options without running', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/check-batch-summary\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/check-batch-summary\.cjs/);
  });

  it('validates the deterministic sample batch summary', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      valid: true,
      totalProcessed: 3,
      acceptedCount: 2,
      rejectedCount: 1,
      trackedAgents: 1,
    });
  });

  it('accepts a consistent summary file with decimal-string epochs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-summary-'));
    try {
      const file = writeTempSummary(dir, validSummary);
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        valid: true,
        totalProcessed: 3,
        acceptedCount: 2,
        rejectedCount: 1,
        trackedAgents: 1,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 when counts or digest lists are inconsistent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-summary-'));
    try {
      const cases = [
        { ...validSummary, acceptedCount: 1 },
        { ...validSummary, anchoredDigests: [digest] },
        { ...validSummary, rejections: [] },
        { ...validSummary, perAgentLastAcceptedEpoch: { [agentId]: '0' } },
        {
          ...validSummary,
          perAgentLastAcceptedEpoch: { [agentId]: '1', [`0x${'bb'.repeat(32)}`]: '1', [`0x${'cc'.repeat(32)}`]: '1' },
        },
      ];
      for (const [index, summary] of cases.entries()) {
        const result = run([writeTempSummary(dir, summary, `case-${index}.json`)]);
        expect(result.status).toBe(1);
        expect(result.stderr).toMatch(/^Inconsistent batch summary: /);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 for unreadable files and malformed summary shapes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-summary-'));
    try {
      const malformed = run([writeTempSummary(dir, '{not json', 'malformed.json')]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read summary');

      const badShapes = [
        [],
        { ...validSummary, totalProcessed: -1 },
        { ...validSummary, anchoredDigests: ['0x1234', digest] },
        { ...validSummary, rejections: [{ agentId, epoch: '01', reason: 'bad epoch' }] },
        { ...validSummary, rejections: [{ agentId, epoch: '1', reason: '' }] },
        { ...validSummary, perAgentLastAcceptedEpoch: { [agentId.toUpperCase().replace('0X', '0x')]: '2' } },
      ];
      for (const [index, summary] of badShapes.entries()) {
        const result = run([writeTempSummary(dir, summary, `shape-${index}.json`)]);
        expect(result.status).toBe(2);
        expect(result.stderr).toMatch(/^Invalid batch summary: /);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
