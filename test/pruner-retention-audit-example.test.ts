import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/pruner-retention-audit.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentA = '0x' + 'aa'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function parseReport(stdout: string) {
  return JSON.parse(stdout);
}

function archiveLine(entry: { agentId: string; epoch: string; anchoredTimestamp: number; attestationDigest: string }) {
  return JSON.stringify(entry);
}

describe('pruner retention audit CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options without running', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stderr).toBe('');
      expect(help.stdout).toMatch(/^Usage: node examples\/pruner-retention-audit\.cjs/);
    }
    for (const args of [['--unknown'], [''], ['a', 'b', 'c'], ['--help', 'archive.jsonl']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/pruner-retention-audit\.cjs/);
    }
  });

  it('explains the sample archive pruning decisions by age, epoch, and whitelist', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = parseReport(result.stdout);
    expect(report.filter).toEqual({
      maxAgeMs: 86_400_000,
      retentionEpochThreshold: '100',
      targetAgentIds: [agentA],
    });
    expect(report.summary).toEqual({
      scannedCount: 5,
      prunedCount: 3,
      retainedCount: 2,
      prunedByAge: 2,
      prunedByEpoch: 2,
    });
    expect(report.entries.map((entry: { decision: string; reason: string }) => [entry.decision, entry.reason])).toEqual([
      ['pruned', 'age+epoch'],
      ['pruned', 'epoch'],
      ['pruned', 'age'],
      ['retained', 'not-targeted'],
      ['retained', 'retained'],
    ]);
    expect(report.entries.map((entry: { epoch: string }) => entry.epoch)).toEqual(['5', '50', '150', '1', '200']);
  });

  it('audits custom archive and filter files with decimal string epochs and case-insensitive whitelist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-retention-audit-'));
    try {
      const now = Date.now();
      const archivePath = join(dir, 'archive.jsonl');
      const filterPath = join(dir, 'filter.json');
      const lines = [
        archiveLine({ agentId: agentA, epoch: '3', anchoredTimestamp: now, attestationDigest: '0x' + '03'.padStart(64, '0') }),
        archiveLine({ agentId: '0x' + 'AA'.repeat(32), epoch: '12', anchoredTimestamp: now - 7_200_000, attestationDigest: '0x' + '0c'.padStart(64, '0') }),
        archiveLine({ agentId: agentB, epoch: '1', anchoredTimestamp: now, attestationDigest: '0x' + '01'.padStart(64, '0') }),
        archiveLine({ agentId: agentA, epoch: '5', anchoredTimestamp: now - 7_200_000, attestationDigest: '0x' + '05'.padStart(64, '0') }),
      ];
      writeFileSync(archivePath, lines.join('\n') + '\n');
      writeFileSync(filterPath, JSON.stringify({
        maxAgeMs: 3_600_000,
        retentionEpochThreshold: '10',
        targetAgentIds: [agentA],
      }));

      const result = run([archivePath, filterPath]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const report = parseReport(result.stdout);
      expect(report.filter).toEqual({
        maxAgeMs: 3_600_000,
        retentionEpochThreshold: '10',
        targetAgentIds: [agentA],
      });
      expect(report.summary).toEqual({
        scannedCount: 4,
        prunedCount: 3,
        retainedCount: 1,
        prunedByAge: 2,
        prunedByEpoch: 2,
      });
      expect(report.entries.map((entry: { decision: string; reason: string }) => [entry.decision, entry.reason])).toEqual([
        ['pruned', 'epoch'],
        ['pruned', 'age'],
        ['retained', 'not-targeted'],
        ['pruned', 'age+epoch'],
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts an empty archive and a filter without an epoch threshold', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-retention-audit-empty-'));
    try {
      const archivePath = join(dir, 'empty.jsonl');
      const filterPath = join(dir, 'filter.json');
      writeFileSync(archivePath, '\n');
      writeFileSync(filterPath, '{}');
      const result = run([archivePath, filterPath]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const report = parseReport(result.stdout);
      expect(report.filter).toEqual({
        maxAgeMs: 86_400_000,
        retentionEpochThreshold: null,
        targetAgentIds: null,
      });
      expect(report.summary).toEqual({
        scannedCount: 0,
        prunedCount: 0,
        retainedCount: 0,
        prunedByAge: 0,
        prunedByEpoch: 0,
      });
      expect(report.entries).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 with a clear error for malformed archive or filter input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-retention-audit-bad-'));
    try {
      const badJsonl = join(dir, 'bad.jsonl');
      writeFileSync(badJsonl, 'not-json\n');
      const badJson = run([badJsonl]);
      expect(badJson.status).toBe(1);
      expect(badJson.stdout).toBe('');
      expect(badJson.stderr).toMatch(/archive line is not valid JSON/);

      const numericEpoch = join(dir, 'epoch.jsonl');
      writeFileSync(numericEpoch, archiveLine({
        agentId: agentA,
        epoch: 3 as unknown as string,
        anchoredTimestamp: Date.now(),
        attestationDigest: '0x' + '03'.padStart(64, '0'),
      }) + '\n');
      const badEpoch = run([numericEpoch]);
      expect(badEpoch.status).toBe(1);
      expect(badEpoch.stderr).toMatch(/epoch must be a positive decimal string/);

      const emptyArchive = join(dir, 'empty.jsonl');
      writeFileSync(emptyArchive, '');
      const badFilter = join(dir, 'bad-filter.json');
      writeFileSync(badFilter, '{"unknown":1}');
      const unknownField = run([emptyArchive, badFilter]);
      expect(unknownField.status).toBe(1);
      expect(unknownField.stderr).toMatch(/unknown filter field "unknown"/);

      const brokenFilter = join(dir, 'broken-filter.json');
      writeFileSync(brokenFilter, '{');
      const notJson = run([emptyArchive, brokenFilter]);
      expect(notJson.status).toBe(1);
      expect(notJson.stderr).toMatch(/filter file is not valid JSON/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
