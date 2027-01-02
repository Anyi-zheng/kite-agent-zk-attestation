import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentExecutionProofSchema, SnarkRecursionOptimizer } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/build-batch-receipt.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const proofs = [
  {
    agentId: '0x' + 'aa'.repeat(32),
    stateHash: '0x' + 'bb'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + 'cc'.repeat(32),
    zkProof: '0x1234',
  },
  {
    agentId: '0x' + 'aa'.repeat(32),
    stateHash: '0x' + 'dd'.repeat(32),
    computationEpoch: '9007199254740994',
    x402ReceiptHash: '0x' + 'ee'.repeat(32),
    zkProof: '0x123456',
    timestamp: 1700000000000,
  },
  {
    agentId: '0x' + 'ff'.repeat(32),
    stateHash: '0x' + '12'.repeat(32),
    computationEpoch: '7',
    x402ReceiptHash: '0x' + '34'.repeat(32),
    zkProof: '0x00',
  },
];

function expectedCommit(serializedProofs: typeof proofs) {
  const parsed = serializedProofs.map((proof) =>
    AgentExecutionProofSchema.parse({
      ...proof,
      computationEpoch: BigInt(proof.computationEpoch),
    })
  );
  return new SnarkRecursionOptimizer().commitProofs(parsed);
}

describe('build-batch-receipt example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects malformed arguments', () => {
    for (const flag of ['--help', '-h']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/build-batch-receipt\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['proofs.json', '0', 'extra'], ['-1']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/build-batch-receipt\.cjs/);
    }
  });

  it('builds the built-in sample receipt for index 1', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const receipt = JSON.parse(result.stdout);
    expect(receipt.index).toBe(1);
    expect(receipt.proofDigests).toHaveLength(2);
    expect(receipt.commitment).toMatch(/^0x[0-9a-f]{64}$/);
    expect(receipt.proof).toMatchObject({
      agentId: '0x' + '11'.repeat(32),
      computationEpoch: '9007199254740994',
      zkProof: '0xabcdef',
    });
  });

  it('builds receipts from a proofs file and selected index', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-build-receipt-'));
    try {
      const file = join(cwd, 'proofs.json');
      writeFileSync(file, JSON.stringify(proofs));
      const commit = expectedCommit(proofs);

      const selected = run([file, '2']);
      expect(selected.status).toBe(0);
      const receipt = JSON.parse(selected.stdout);
      expect(receipt).toEqual({
        index: 2,
        proofDigests: commit.proofDigests,
        proof: proofs[2],
        commitment: commit.commitment,
      });

      const defaulted = run([file]);
      expect(defaulted.status).toBe(0);
      const first = JSON.parse(defaulted.stdout);
      expect(first.index).toBe(0);
      expect(first.proof).toEqual(proofs[0]);
      expect(first.proofDigests).toEqual(commit.proofDigests);
      expect(first.commitment).toBe(commit.commitment);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('rejects unreadable, empty, malformed and out-of-range inputs', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'kite-build-receipt-'));
    try {
      const write = (name: string, value: string) => {
        const file = join(cwd, name);
        writeFileSync(file, value);
        return file;
      };
      const validFile = write('valid.json', JSON.stringify(proofs));
      const cases: Array<[string[], RegExp]> = [
        [[join(cwd, 'missing.json')], /Batch receipt build failed: unable to read proofs JSON/],
        [[write('broken.json', '{')], /Batch receipt build failed: unable to read proofs JSON/],
        [[write('empty.json', '[]')], /proofs JSON must be a non-empty array/],
        [[write('not-object.json', JSON.stringify([1]))], /proof\[0\] must be a JSON object/],
        [
          [write('bad-epoch.json', JSON.stringify([{ ...proofs[0], computationEpoch: '042' }]))],
          /proof\[0\]\.computationEpoch must be a canonical positive decimal string/,
        ],
        [
          [write('bad-schema.json', JSON.stringify([{ ...proofs[0], zkProof: '0x123' }]))],
          /proof\[0\] is invalid/,
        ],
        [[validFile, '3'], /index 3 is outside the proof array/],
        [[validFile, 'abc'], /index must be a non-negative integer/],
      ];
      for (const [args, message] of cases) {
        const result = run(args);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(message);
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
