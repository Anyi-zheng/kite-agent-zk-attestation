import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentStateTree } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/attestation-lifecycle.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('attestation lifecycle example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/attestation-lifecycle\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['--json', 'extra']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/attestation-lifecycle\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('runs the local lifecycle and prints a structured summary', () => {
    const result = run(['--json']);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const summary = JSON.parse(result.stdout);
    const tree = new AgentStateTree(
      ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}` as `0x${string}`)
    );
    const agentA = `0x${'aa'.repeat(32)}`;
    const agentB = `0x${'bb'.repeat(32)}`;

    expect(summary.stateRoot).toBe(tree.getRoot());
    expect(summary.verifiedActions).toBe(3);
    expect(summary.tamperedRejected).toBe(true);
    expect(summary.batch.totalProcessed).toBe(5);
    expect(summary.batch.acceptedCount).toBe(3);
    expect(summary.batch.rejectedCount).toBe(2);
    expect(summary.batch.rejectionReasons).toHaveLength(2);
    expect(summary.batch.rejectionReasons.some((reason: string) => /strict ordering/i.test(reason))).toBe(true);
    expect(summary.batch.rejectionReasons.some((reason: string) => /schema validation failed/i.test(reason))).toBe(true);
    expect(summary.batch.perAgentLastAcceptedEpoch).toEqual({ [agentA]: '2', [agentB]: '1' });
    expect(summary.batchCommitment).toMatch(/^0x[0-9a-f]{64}$/);
    expect(summary.proofDigests).toHaveLength(3);
    expect(summary.proofDigests.every((digest: string) => /^0x[0-9a-f]{64}$/.test(digest))).toBe(true);
    expect(summary.pruner.preview).toEqual({
      scannedCount: 4,
      prunedCount: 1,
      retainedCount: 3,
      prunedEpochs: [{ agentId: agentB, epoch: '2' }],
    });
    expect(summary.pruner.prunedCount).toBe(1);
    expect(summary.pruner.remainingRecords).toBe(3);
  });

  it('prints a human-readable summary matching the JSON output', () => {
    const json = JSON.parse(run(['--json']).stdout);
    const human = run([]);
    expect(human.status).toBe(0);
    expect(human.stderr).toBe('');
    expect(human.stdout).toContain(`State root: ${json.stateRoot}`);
    expect(human.stdout).toContain('Verified 3 inclusion paths');
    expect(human.stdout).toContain('Tampered action rejected');
    expect(human.stdout).toContain('Batch processed 5 proofs: 3 accepted, 2 rejected');
    expect(human.stdout).toContain(`Batch commitment: ${json.batchCommitment}`);
    expect(human.stdout).toContain('Pruned 1 of 4 archived records; 3 remain');
  });
});
