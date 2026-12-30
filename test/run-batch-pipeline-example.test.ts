import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

type ExampleReport = {
  stateRoot: string;
  inclusions: { verified: number; total: number; tamperedRejected: boolean };
  batch: {
    totalProcessed: number;
    acceptedCount: number;
    rejectedCount: number;
    anchoredDigests: string[];
    rejections: Array<{ agentId: string; epoch: string; reason: string }>;
    perAgentLastAcceptedEpoch: Record<string, string>;
    commitment: string;
    proofDigestCount: number;
  };
};

const require = createRequire(import.meta.url);
const script = fileURLToPath(new URL('../examples/run-batch-pipeline.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentId = '0x' + 'aa'.repeat(32);

let runDemo: () => Promise<ExampleReport>;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

beforeAll(() => {
  if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
  }
  ({ runDemo } = require('../examples/run-batch-pipeline.cjs') as {
    runDemo: () => Promise<ExampleReport>;
  });
});

describe('run-batch-pipeline example', () => {
  it('checks disclosures, rejects a duplicate strict epoch and commits the ordered batch', async () => {
    const report = await runDemo();
    expect(report.inclusions).toEqual({ verified: 3, total: 3, tamperedRejected: true });
    expect(report.stateRoot).toMatch(/^0x[0-9a-f]{64}$/);
    expect(report.batch.totalProcessed).toBe(3);
    expect(report.batch.acceptedCount).toBe(2);
    expect(report.batch.rejectedCount).toBe(1);
    expect(report.batch.anchoredDigests).toHaveLength(2);
    for (const digest of report.batch.anchoredDigests) {
      expect(digest).toMatch(/^0x[0-9a-f]{64}$/);
    }
    expect(report.batch.anchoredDigests[0]).not.toBe(report.batch.anchoredDigests[1]);
    expect(report.batch.rejections).toEqual([{
      agentId,
      epoch: '1',
      reason: 'Strict ordering violation: epoch 1 is not strictly greater than previous batch epoch 1',
    }]);
    expect(report.batch.perAgentLastAcceptedEpoch).toEqual({ [agentId]: '2' });
    expect(report.batch.commitment).toMatch(/^0x[0-9a-f]{64}$/);
    expect(report.batch.proofDigestCount).toBe(3);
  });

  it('prints the JSON report from the CLI', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout) as ExampleReport;
    expect(report.batch.acceptedCount).toBe(2);
    expect(report.batch.rejections[0]!.epoch).toBe('1');
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toBe('Usage: node examples/run-batch-pipeline.cjs\n');

    const bad = run(['unexpected']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toBe('Usage: node examples/run-batch-pipeline.cjs\n');
  });
});
