import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/compare-batch-policies.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

type PolicySummary = {
  totalProcessed: number;
  acceptedCount: number;
  rejectedCount: number;
  anchoredDigests: string[];
  rejections: Array<{ agentId: string; epoch: string; reason: string }>;
  perAgentLastAcceptedEpoch: Record<string, string>;
};

type Report = {
  proofCount: number;
  policies: Record<string, PolicySummary>;
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const agentA = '0x' + 'aa'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);

const proof = (agentId: string, computationEpoch: string) => ({
  agentId,
  stateHash: '0x' + '11'.repeat(32),
  computationEpoch,
  x402ReceiptHash: '0x' + '22'.repeat(32),
  zkProof: '0x1234',
});

describe('batch policy comparison example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments without writing output', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/compare-batch-policies\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['one.json', 'two.json'], ['']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/compare-batch-policies\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('compares all four policies on the built-in sample batch', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const report = JSON.parse(result.stdout) as Report;
    expect(report.proofCount).toBe(4);
    expect(Object.keys(report.policies)).toEqual([
      'default',
      'strictEpochOrdering',
      'stopOnFirstRejection',
      'strictAndStop',
    ]);

    const { default: base, strictEpochOrdering, stopOnFirstRejection, strictAndStop } = report.policies;
    expect(base).toMatchObject({ totalProcessed: 4, acceptedCount: 3, rejectedCount: 1 });
    expect(base.rejections).toEqual([
      {
        agentId: agentA,
        epoch: '1',
        reason: expect.stringContaining('Epoch rollback or replay detected'),
      },
    ]);
    expect(base.perAgentLastAcceptedEpoch).toEqual({
      [agentA.toLowerCase()]: '2',
      [agentB.toLowerCase()]: '2',
    });

    expect(strictEpochOrdering).toMatchObject({ totalProcessed: 4, acceptedCount: 3, rejectedCount: 1 });
    expect(strictEpochOrdering.rejections).toEqual([
      {
        agentId: agentA,
        epoch: '1',
        reason: expect.stringContaining('Strict ordering violation'),
      },
    ]);

    expect(stopOnFirstRejection).toMatchObject({ totalProcessed: 3, acceptedCount: 2, rejectedCount: 1 });
    expect(stopOnFirstRejection.rejections[0].reason).toContain('Epoch rollback or replay detected');
    expect(stopOnFirstRejection.perAgentLastAcceptedEpoch).toEqual({
      [agentA.toLowerCase()]: '2',
      [agentB.toLowerCase()]: '1',
    });

    expect(strictAndStop).toMatchObject({ totalProcessed: 3, acceptedCount: 2, rejectedCount: 1 });
    expect(strictAndStop.rejections[0].reason).toContain('Strict ordering violation');
    expect(strictAndStop.perAgentLastAcceptedEpoch).toEqual({
      [agentA.toLowerCase()]: '2',
      [agentB.toLowerCase()]: '1',
    });

    for (const summary of Object.values(report.policies)) {
      expect(summary.anchoredDigests).toHaveLength(summary.acceptedCount);
    }
  });

  it('reads custom proofs from JSON and reports malformed files with distinct exit codes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-policy-'));
    try {
      const validFile = join(dir, 'proofs.json');
      writeFileSync(validFile, JSON.stringify([
        proof(agentA, '1'),
        proof(agentA, '2'),
      ]));
      const valid = run([validFile]);
      expect(valid.status).toBe(0);
      expect(valid.stderr).toBe('');
      const report = JSON.parse(valid.stdout) as Report;
      expect(report.proofCount).toBe(2);
      for (const summary of Object.values(report.policies)) {
        expect(summary).toMatchObject({ totalProcessed: 2, acceptedCount: 2, rejectedCount: 0 });
        expect(summary.rejections).toEqual([]);
        expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentA.toLowerCase()]: '2' });
      }

      const invalidProof = join(dir, 'invalid-proof.json');
      writeFileSync(invalidProof, JSON.stringify([proof(agentA, '01')]));
      const rejected = run([invalidProof]);
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('canonical positive decimal string');

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const parseFailure = run([malformed]);
      expect(parseFailure.status).toBe(2);
      expect(parseFailure.stderr).toContain('Unable to read proofs');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
