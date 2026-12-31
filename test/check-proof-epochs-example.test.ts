import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { analyzeProofs, parseEpoch } = require('../examples/check-proof-epochs.cjs');
const script = fileURLToPath(new URL('../examples/check-proof-epochs.cjs', import.meta.url));

const AGENT_A = `0x${'11'.repeat(32)}`;
const AGENT_B = `0x${'ab'.repeat(32)}`;
const baseProof = {
  stateHash: `0x${'aa'.repeat(32)}`,
  x402ReceiptHash: `0x${'bb'.repeat(32)}`,
  zkProof: '0x1234',
};

describe('examples/check-proof-epochs', () => {
  it('accepts monotonically increasing epochs per agent and keeps agents independent', () => {
    const report = analyzeProofs([
      { agentId: AGENT_A, computationEpoch: '1', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '9007199254740993', ...baseProof },
      { agentId: AGENT_B, computationEpoch: 2, ...baseProof },
      { agentId: `0x${'AB'.repeat(32)}`, computationEpoch: '3', ...baseProof, timestamp: 1700000000 },
    ]);
    expect(report).toEqual({
      valid: true,
      proofCount: 4,
      agents: [
        { agentId: AGENT_A, count: 2, firstEpoch: '1', lastEpoch: '9007199254740993' },
        { agentId: AGENT_B, count: 2, firstEpoch: '2', lastEpoch: '3' },
      ],
      issues: [],
    });
  });

  it('reports duplicate and out-of-order epochs using the highest prior epoch', () => {
    const report = analyzeProofs([
      { agentId: AGENT_A, computationEpoch: '5', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '5', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '4', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '6', ...baseProof },
      { agentId: AGENT_B, computationEpoch: '1', ...baseProof },
    ]);
    expect(report.valid).toBe(false);
    expect(report.issues).toHaveLength(2);
    expect(report.issues[0]).toMatchObject({ index: 1, agentId: AGENT_A, epoch: '5', previousEpoch: '5' });
    expect(report.issues[0].reason).toContain('Duplicate epoch 5');
    expect(report.issues[1]).toMatchObject({ index: 2, agentId: AGENT_A, epoch: '4', previousEpoch: '5' });
    expect(report.issues[1].reason).toContain('Out-of-order epoch 4');
    expect(report.agents).toEqual([
      { agentId: AGENT_A, count: 4, firstEpoch: '5', lastEpoch: '6' },
      { agentId: AGENT_B, count: 1, firstEpoch: '1', lastEpoch: '1' },
    ]);
  });

  it('reports schema errors without advancing the agent sequence', () => {
    const report = analyzeProofs([
      { agentId: AGENT_A, computationEpoch: '2', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '3', ...baseProof, zkProof: '0x123' },
      { agentId: '0x1234', computationEpoch: '1', ...baseProof },
      { agentId: AGENT_A, computationEpoch: '3', ...baseProof },
      'not-an-object',
    ]);
    expect(report.valid).toBe(false);
    expect(report.issues.map((issue: { index: number }) => issue.index)).toEqual([1, 2, 4]);
    expect(report.issues[0].reason).toContain('zkProof must be a non-empty whole-byte hex string');
    expect(report.issues[1].reason).toContain('agentId must be a 32-byte hex string');
    expect(report.issues[2].reason).toContain('proof must be an object');
    expect(report.agents).toEqual([{ agentId: AGENT_A, count: 2, firstEpoch: '2', lastEpoch: '3' }]);
  });

  it('rejects invalid epoch encodings and non-array inputs', () => {
    expect(parseEpoch('0')).toBeUndefined();
    expect(parseEpoch('01')).toBeUndefined();
    expect(parseEpoch('-1')).toBeUndefined();
    expect(parseEpoch(1.5)).toBeUndefined();
    expect(parseEpoch(Number.MAX_SAFE_INTEGER + 1)).toBeUndefined();
    expect(parseEpoch('0x10')).toBeUndefined();
    expect(parseEpoch(2n ** 256n)).toBeUndefined();
    expect(parseEpoch(2n ** 256n - 1n)).toBe(2n ** 256n - 1n);
    expect(() => analyzeProofs({ proofs: [] })).toThrow(/proofs must be an array/);
  });

  it('prints usage for help and argument errors without running the check', () => {
    for (const { args, status } of [
      { args: ['--help'], status: 0 },
      { args: ['-h'], status: 0 },
      { args: ['--help', 'extra'], status: 2 },
      { args: ['--unknown'], status: 2 },
      { args: ['first.json', 'second.json'], status: 2 },
      { args: [''], status: 2 },
    ]) {
      const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
      expect(result.status).toBe(status);
      expect(status === 0 ? result.stdout : result.stderr).toMatch(/^Usage: node examples\/check-proof-epochs\.cjs/);
      expect(status === 0 ? result.stderr : result.stdout).toBe('');
    }
  });

  it('checks sample proofs with no arguments and JSON files with exit codes 0, 1, 2', () => {
    const direct = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(direct.status).toBe(0);
    expect(JSON.parse(direct.stdout)).toMatchObject({ valid: true, proofCount: 3 });
    expect(direct.stderr).toBe('');

    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-epochs-'));
    try {
      const validPath = join(dir, 'valid.json');
      writeFileSync(validPath, JSON.stringify([
        { agentId: AGENT_A, computationEpoch: '1', ...baseProof },
        { agentId: AGENT_A, computationEpoch: '2', ...baseProof },
      ]));
      const valid = spawnSync(process.execPath, [script, validPath], { encoding: 'utf8' });
      expect(valid.status).toBe(0);
      expect(JSON.parse(valid.stdout).valid).toBe(true);

      const invalidPath = join(dir, 'invalid.json');
      writeFileSync(invalidPath, JSON.stringify([
        { agentId: AGENT_A, computationEpoch: '2', ...baseProof },
        { agentId: AGENT_A, computationEpoch: '2', ...baseProof },
      ]));
      const invalid = spawnSync(process.execPath, [script, invalidPath], { encoding: 'utf8' });
      expect(invalid.status).toBe(1);
      expect(JSON.parse(invalid.stdout)).toMatchObject({ valid: false, proofCount: 2 });

      const malformedPath = join(dir, 'malformed.json');
      writeFileSync(malformedPath, '{');
      const malformed = spawnSync(process.execPath, [script, malformedPath], { encoding: 'utf8' });
      expect(malformed.status).toBe(2);
      expect(malformed.stdout).toBe('');
      expect(malformed.stderr).toContain('Unable to read proofs file');

      const objectPath = join(dir, 'object.json');
      writeFileSync(objectPath, JSON.stringify({ proofs: [] }));
      const objectResult = spawnSync(process.execPath, [script, objectPath], { encoding: 'utf8' });
      expect(objectResult.status).toBe(2);
      expect(objectResult.stderr).toContain('Invalid proofs file: proofs must be an array');

      const missing = spawnSync(process.execPath, [script, join(dir, 'missing.json')], { encoding: 'utf8' });
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read proofs file');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
