import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { serializeAgentExecutionProof } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/proof-json.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const maxEpochProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 2n ** 256n - 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0xabcdef',
} as const;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('proof-json example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected options', () => {
    for (const option of ['--help', '-h']) {
      const help = run([option]);
      expect(help.status).toBe(0);
      expect(help.stderr).toBe('');
      expect(help.stdout).toMatch(/^Usage: node examples\/proof-json\.cjs/);
    }
    for (const args of [['--unknown'], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/proof-json\.cjs/);
    }
  });

  it('round-trips a sample proof with the maximum uint256 epoch as a decimal string', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(`Sample epoch: ${(2n ** 256n - 1n).toString()}`);
    expect(result.stdout).toContain('Epoch JSON type: string');
    expect(result.stdout).toContain('Round-trip verified');
  });

  it('validates a serialized proof file and prints its canonical JSON form', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-json-'));
    try {
      const file = join(dir, 'proof.json');
      const serialized = serializeAgentExecutionProof({
        ...maxEpochProof,
        timestamp: 1_700_000_000,
      });
      writeFileSync(file, JSON.stringify({ ...serialized, extra: 'discarded' }));
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const output = JSON.parse(result.stdout);
      expect(output).toEqual(serialized);
      expect(output.computationEpoch).toBe((2n ** 256n - 1n).toString());
      expect(output.timestamp).toBe(1_700_000_000);
      expect('extra' in output).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects an invalid serialized proof with exit status 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-invalid-'));
    try {
      const file = join(dir, 'proof.json');
      const serialized = serializeAgentExecutionProof(maxEpochProof);
      writeFileSync(file, JSON.stringify({ ...serialized, computationEpoch: '0100' }));
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('Invalid proof:');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports unreadable or malformed files with exit status 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-unreadable-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      for (const file of [malformed, join(dir, 'missing.json')]) {
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('Unable to read proof:');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
