import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { SnarkRecursionOptimizer, type AgentExecutionProof } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/fold-proofs-legacy.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const sampleProofs: AgentExecutionProof[] = [
  {
    agentId: ('0x' + '11'.repeat(32)) as AgentExecutionProof['agentId'],
    stateHash: ('0x' + '22'.repeat(32)) as AgentExecutionProof['stateHash'],
    computationEpoch: 9007199254740993n,
    x402ReceiptHash: ('0x' + '33'.repeat(32)) as AgentExecutionProof['x402ReceiptHash'],
    zkProof: '0xabcd',
  },
  {
    agentId: ('0x' + '44'.repeat(32)) as AgentExecutionProof['agentId'],
    stateHash: ('0x' + '55'.repeat(32)) as AgentExecutionProof['stateHash'],
    computationEpoch: 42n,
    x402ReceiptHash: ('0x' + '66'.repeat(32)) as AgentExecutionProof['x402ReceiptHash'],
    zkProof: ('0x' + 'ef'.repeat(33)) as AgentExecutionProof['zkProof'],
  },
];

describe('legacy foldProofs example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/fold-proofs-legacy\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['first.json', 'second.json'], ['']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/fold-proofs-legacy\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('prints the legacy node shape and confirms it matches commitProofs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const report = JSON.parse(result.stdout);
    const optimizer = new SnarkRecursionOptimizer();
    expect(report).toEqual({
      proofCount: 2,
      legacyNode: optimizer.foldProofs(sampleProofs),
      commitment: optimizer.commitProofs(sampleProofs),
      legacyMatchesCommitment: true,
    });
    expect(report.legacyNode.depth).toBe(0);
    expect(report.legacyNode.nodeId).toBe(report.commitment.commitment);
    expect(report.legacyNode.aggregatedProof).toBe(report.commitment.commitment);
    expect(report.legacyNode.subProofDigests).toEqual(report.commitment.proofDigests);
  });

  it('parses proofs from a JSON file and restores decimal epochs as bigint', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-fold-legacy-'));
    try {
      const input = join(dir, 'proofs.json');
      writeFileSync(input, JSON.stringify([
        {
          agentId: '0x' + 'aa'.repeat(32),
          stateHash: '0x' + 'bb'.repeat(32),
          computationEpoch: '9007199254740993',
          x402ReceiptHash: '0x' + 'cc'.repeat(32),
          zkProof: '0x' + '12'.repeat(33),
          timestamp: 1700000000,
        },
      ]));
      const result = run([input]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const report = JSON.parse(result.stdout);
      const proof: AgentExecutionProof = {
        agentId: ('0x' + 'aa'.repeat(32)) as AgentExecutionProof['agentId'],
        stateHash: ('0x' + 'bb'.repeat(32)) as AgentExecutionProof['stateHash'],
        computationEpoch: 9007199254740993n,
        x402ReceiptHash: ('0x' + 'cc'.repeat(32)) as AgentExecutionProof['x402ReceiptHash'],
        zkProof: ('0x' + '12'.repeat(33)) as AgentExecutionProof['zkProof'],
        timestamp: 1700000000,
      };
      const optimizer = new SnarkRecursionOptimizer();
      expect(report.proofCount).toBe(1);
      expect(report.legacyNode).toEqual(optimizer.foldProofs([proof]));
      expect(report.commitment).toEqual(optimizer.commitProofs([proof]));
      expect(report.legacyMatchesCommitment).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('distinguishes unreadable files from invalid proof payloads', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-fold-legacy-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read proofs');

      const malformedJson = join(dir, 'malformed.json');
      writeFileSync(malformedJson, '{not json');
      const malformed = run([malformedJson]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read proofs');

      const serializedSample = {
        agentId: '0x' + '11'.repeat(32),
        stateHash: '0x' + '22'.repeat(32),
        computationEpoch: '9007199254740993',
        x402ReceiptHash: '0x' + '33'.repeat(32),
        zkProof: '0xabcd',
      };

      const notArray = join(dir, 'object.json');
      writeFileSync(notArray, JSON.stringify(serializedSample));
      const objectResult = run([notArray]);
      expect(objectResult.status).toBe(1);
      expect(objectResult.stderr).toContain('proofs JSON must be a non-empty array');

      const empty = join(dir, 'empty.json');
      writeFileSync(empty, '[]');
      const emptyResult = run([empty]);
      expect(emptyResult.status).toBe(1);
      expect(emptyResult.stderr).toContain('proofs JSON must be a non-empty array');

      const badEpoch = join(dir, 'bad-epoch.json');
      writeFileSync(badEpoch, JSON.stringify([
        { ...serializedSample, computationEpoch: '09' },
      ]));
      const epochResult = run([badEpoch]);
      expect(epochResult.status).toBe(1);
      expect(epochResult.stderr).toContain('canonical positive decimal string');

      const badProof = join(dir, 'bad-proof.json');
      writeFileSync(badProof, JSON.stringify([
        { ...serializedSample, zkProof: '0x1' },
      ]));
      const proofResult = run([badProof]);
      expect(proofResult.status).toBe(1);
      expect(proofResult.stderr).toContain('Legacy fold failed');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
