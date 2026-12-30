import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/simulate-batch.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('simulate-batch example CLI', () => {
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
    expect(help.stdout).toMatch(/^Usage: node examples\/simulate-batch\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/simulate-batch\.cjs/);
  });

  it('simulates best-effort and strict batch settlement with lossless epochs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const report = JSON.parse(result.stdout);
    expect(report.batchSize).toBe(5);
    expect(typeof report.note).toBe('string');

    // Best-effort: the replayed epoch and the malformed entry are rejected, the rest settle.
    expect(report.bestEffort.totalProcessed).toBe(5);
    expect(report.bestEffort.acceptedCount).toBe(3);
    expect(report.bestEffort.rejectedCount).toBe(2);
    expect(report.bestEffort.rejections.map((r: { reason: string }) => r.reason).join(' '))
      .toMatch(/Epoch rollback or replay/);
    expect(report.bestEffort.rejections.map((r: { reason: string }) => r.reason).join(' '))
      .toMatch(/Schema validation failed/);
    // Epochs survive the JSON round trip as decimal strings.
    expect(report.bestEffort.perAgentLastAcceptedEpoch['0x' + 'aa'.repeat(32)]).toBe('12');
    expect(BigInt(report.bestEffort.perAgentLastAcceptedEpoch['0x' + 'aa'.repeat(32)])).toBe(12n);

    // Strict ordering with stopOnFirstRejection halts at the replayed epoch.
    expect(report.strictOrdering.totalProcessed).toBe(4);
    expect(report.strictOrdering.acceptedCount).toBe(3);
    expect(report.strictOrdering.rejectedCount).toBe(1);
    expect(report.strictOrdering.rejections[0].reason).toMatch(/Strict ordering violation/);
  });

  it('writes the report to an output path when one is given', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simulate-batch-'));
    const target = join(dir, 'report.json');
    try {
      const result = run([target]);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
      const report = JSON.parse(execFileSync(process.execPath, ['-e', `process.stdout.write(require('node:fs').readFileSync(process.argv[1], 'utf8'))`, target], { encoding: 'utf8' }));
      expect(report.bestEffort.acceptedCount).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
