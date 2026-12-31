import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/split-proof-batch.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const hex32 = (byte: string) => `0x${byte.repeat(32)}`;

function proof(agentId: string, epoch: string, stateByte = '22', extra: Record<string, unknown> = {}) {
  return {
    agentId,
    stateHash: hex32(stateByte),
    computationEpoch: epoch,
    x402ReceiptHash: hex32('33'),
    zkProof: '0xdeadbeef',
    ...extra,
  };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withJsonFile(value: unknown, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-split-proof-batch-'));
  try {
    const file = join(dir, 'proofs.json');
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('proof batch split CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or extra arguments without reading files', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/split-proof-batch\.cjs/);
    expect(help.stderr).toBe('');

    const unknown = run(['--unknown']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/^Usage: node examples\/split-proof-batch\.cjs/);

    const extra = run(['one.json', 'two.json']);
    expect(extra.status).toBe(2);
  });

  it('splits the sample batch by agent and locks the ordered per-agent commitments', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      totalProofs: 3,
      groups: [
        {
          agentId: hex32('55'),
          proofCount: 1,
          epochs: ['1'],
          commitment: '0xd19d11b90da6f4161daf4b2521e608ce331ee09907ce9b6ad3cf082d745a85f6',
          proofDigests: [
            '0x0551d0096ec82dc3336a6bd3357c7861426e7056df200782c02056a9ab62c43d',
          ],
        },
        {
          agentId: hex32('ab'),
          proofCount: 2,
          epochs: ['9007199254740993', '2'],
          commitment: '0x262837acf1c9059a3eff19e1efc9fc5f55d7ef5bddcf0c68b134f648b3db9056',
          proofDigests: [
            '0xf9f888130cc29ba2304d7f2abee48f68a19eca7c7ec9d627a835ea310f1888d4',
            '0x1c0990d46c38b88f9bd6aa6f606fd41e459a165f79c4e83d7a81e83dd8f15075',
          ],
        },
      ],
    });
  });

  it('merges case variants, preserves order and duplicates, and ignores timestamps in commitments', () => {
    const agentA = hex32('aa');
    const agentB = hex32('bb');
    const proofs = [
      proof(agentA.toUpperCase().replace('0X', '0x'), '5', '01', { timestamp: 1700000000000 }),
      proof(agentB, '1', '02'),
      proof(agentA, '6', '03', { timestamp: 1700000000001 }),
      proof(agentA, '6', '03'),
    ];

    withJsonFile(proofs, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const report = JSON.parse(result.stdout);
      expect(report.totalProofs).toBe(4);
      expect(report.groups.map((group: { agentId: string }) => group.agentId)).toEqual([
        agentA,
        agentB,
      ]);
      expect(report.groups[0].proofCount).toBe(3);
      expect(report.groups[0].epochs).toEqual(['5', '6', '6']);
      expect(report.groups[1].proofCount).toBe(1);
      expect(report.groups[1].epochs).toEqual(['1']);

      const optimizer = new SnarkRecursionOptimizer();
      const withBigintEpoch = (item: ReturnType<typeof proof>) => ({
        ...item,
        computationEpoch: BigInt(item.computationEpoch),
      });
      const expectedA = optimizer.commitProofs([
        withBigintEpoch(proof(agentA, '5', '01')) as never,
        withBigintEpoch(proof(agentA, '6', '03')) as never,
        withBigintEpoch(proof(agentA, '6', '03')) as never,
      ]);
      expect(report.groups[0].commitment).toBe(expectedA.commitment);
      expect(report.groups[0].proofDigests).toEqual(expectedA.proofDigests);

      const expectedB = optimizer.commitProofs([withBigintEpoch(proof(agentB, '1', '02')) as never]);
      expect(report.groups[1].commitment).toBe(expectedB.commitment);
    });
  });

  it('returns an empty report for an empty batch', () => {
    withJsonFile([], (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({ totalProofs: 0, groups: [] });
    });
  });

  it('rejects unreadable or malformed JSON with exit code 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-split-proof-batch-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const badJson = run([malformed]);
      expect(badJson.status).toBe(2);
      expect(badJson.stderr).toMatch(/^Unable to parse proof batch JSON:/);

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/^Unable to read proof batch:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    withJsonFile({ proofs: [] }, (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^proof batch must be a JSON array/);
    });
  });

  it('reports the index and field of invalid proofs', () => {
    withJsonFile([proof(hex32('aa'), '1'), 'not-an-object'], (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stderr).toBe('proof[1] must be an object\n');
    });

    withJsonFile([proof(hex32('aa'), '1'), proof(hex32('aa'), '01')], (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stderr).toBe(
        'proof[1].computationEpoch must be a canonical positive decimal string\n',
      );
    });

    withJsonFile([proof(hex32('aa'), '1', '22', { zkProof: '0x1' })], (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^proof\[0\] is invalid: .*zkProof/);
    });
  });
});
