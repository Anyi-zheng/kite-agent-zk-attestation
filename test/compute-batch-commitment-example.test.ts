import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer, type AgentExecutionProof } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/compute-batch-commitment.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('compute-batch-commitment example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const flag of ['--help', '-h']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/compute-batch-commitment\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['first.json', 'second.json'], ['-']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/compute-batch-commitment\.cjs/);
    }
  });

  it('computes the sample pair with epochs beyond the safe integer range', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const output = JSON.parse(result.stdout) as { proofDigests: string[]; commitment: string };
    const sample: AgentExecutionProof[] = [
      {
        agentId: `0x${'11'.repeat(32)}`,
        stateHash: `0x${'22'.repeat(32)}`,
        computationEpoch: 9007199254740993n,
        x402ReceiptHash: `0x${'33'.repeat(32)}`,
        zkProof: '0xabcd',
      },
      {
        agentId: `0x${'44'.repeat(32)}`,
        stateHash: `0x${'55'.repeat(32)}`,
        computationEpoch: 9007199254740994n,
        x402ReceiptHash: `0x${'66'.repeat(32)}`,
        zkProof: '0xabce',
      },
    ];
    const expected = new SnarkRecursionOptimizer().commitProofs(sample);

    expect(output).toEqual(expected);
    expect(output.proofDigests).toHaveLength(2);
    expect(output.commitment).toMatch(/^0x[0-9a-fA-F]{64}$/);
  });

  it('commits proofs read from a JSON file in order, preserving duplicates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-commitment-'));
    try {
      const proof = {
        agentId: `0x${'aa'.repeat(32)}`,
        stateHash: `0x${'bb'.repeat(32)}`,
        computationEpoch: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
        x402ReceiptHash: `0x${'cc'.repeat(32)}`,
        zkProof: '0x1234',
        timestamp: 1700000000,
      };
      const file = join(dir, 'proofs.json');
      writeFileSync(file, JSON.stringify([proof, proof]));

      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const output = JSON.parse(result.stdout) as { proofDigests: string[]; commitment: string };
      const expected = new SnarkRecursionOptimizer().commitProofs([
        { ...proof, computationEpoch: BigInt(proof.computationEpoch) },
        { ...proof, computationEpoch: BigInt(proof.computationEpoch) },
      ]);

      expect(output).toEqual(expected);
      expect(output.proofDigests[0]).toBe(output.proofDigests[1]);
      expect(new SnarkRecursionOptimizer().commitProofs([{
        ...proof,
        computationEpoch: BigInt(proof.computationEpoch),
      }]).commitment).not.toBe(output.commitment);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['malformed JSON', '{not json'],
    ['non-array payload', JSON.stringify({ proofs: [] })],
    ['empty array', '[]'],
    ['non-object proof', JSON.stringify([42])],
    ['numeric epoch', JSON.stringify([{
      agentId: `0x${'11'.repeat(32)}`,
      stateHash: `0x${'22'.repeat(32)}`,
      computationEpoch: 9007199254740993,
      x402ReceiptHash: `0x${'33'.repeat(32)}`,
      zkProof: '0xabcd',
    }])],
    ['non-canonical epoch', JSON.stringify([{
      agentId: `0x${'11'.repeat(32)}`,
      stateHash: `0x${'22'.repeat(32)}`,
      computationEpoch: '0100',
      x402ReceiptHash: `0x${'33'.repeat(32)}`,
      zkProof: '0xabcd',
    }])],
    ['out-of-range epoch', JSON.stringify([{
      agentId: `0x${'11'.repeat(32)}`,
      stateHash: `0x${'22'.repeat(32)}`,
      computationEpoch: (2n ** 256n).toString(),
      x402ReceiptHash: `0x${'33'.repeat(32)}`,
      zkProof: '0xabcd',
    }])],
  ])('exits 1 with a clear message for %s', (_label, contents) => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-batch-commitment-'));
    try {
      const file = join(dir, 'invalid.json');
      writeFileSync(file, contents);
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/^Batch commitment failed: /);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
