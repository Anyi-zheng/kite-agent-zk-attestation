import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/check-pruning-report.cjs', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const validReport = {
  scannedCount: 3,
  prunedCount: 1,
  retainedCount: 2,
  prunedEpochs: [
    { agentId: '0x' + 'aA'.repeat(32), epoch: '9007199254740993' },
  ],
};

describe('check-pruning-report example CLI', () => {
  it('prints usage for help and rejects unknown options', () => {
    for (const flag of ['--help', '-h']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/check-pruning-report\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/check-pruning-report\.cjs/);
    }
  });

  it('validates the built-in sample report', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe('Pruning report is consistent: 1 of 2 entries pruned.\n');
  });

  it('accepts a saved report with a uint256-safe decimal epoch', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-report-'));
    try {
      const file = join(dir, 'report.json');
      writeFileSync(file, JSON.stringify(validReport));
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('Pruning report is consistent: 1 of 3 entries pruned.\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['non-object', '[]', /report must be a JSON object/],
    ['negative count', { ...validReport, retainedCount: -1 }, /retainedCount must be a non-negative safe integer/],
    ['fractional count', { ...validReport, scannedCount: 2.5 }, /scannedCount must be a non-negative safe integer/],
    ['non-array prunedEpochs', { ...validReport, prunedEpochs: {} }, /prunedEpochs must be an array/],
    ['count mismatch', { ...validReport, prunedCount: 2 }, /prunedCount must equal/],
    ['total mismatch', { ...validReport, retainedCount: 1 }, /scannedCount must equal/],
    ['bad agentId', { ...validReport, prunedEpochs: [{ agentId: '0x123', epoch: '1' }] }, /whole-byte hex/],
    ['numeric epoch', { ...validReport, prunedEpochs: [{ agentId: '0x' + '11'.repeat(32), epoch: 1 }] }, /canonical positive decimal string/],
    ['leading zero epoch', { ...validReport, prunedEpochs: [{ agentId: '0x' + '11'.repeat(32), epoch: '01' }] }, /canonical positive decimal string/],
    ['epoch above uint256', { ...validReport, prunedEpochs: [{ agentId: '0x' + '11'.repeat(32), epoch: (2n ** 256n).toString() }] }, /fit in uint256/],
  ])('rejects a report with %s', (_label, report, message) => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-report-'));
    try {
      const file = join(dir, 'report.json');
      writeFileSync(file, JSON.stringify(report));
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(message);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 when the report cannot be read or parsed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-pruning-report-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      for (const file of [malformed, join(dir, 'missing.json')]) {
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stderr).toMatch(/^Unable to read pruning report:/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
