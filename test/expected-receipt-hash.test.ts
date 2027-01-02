import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeBatchCommitment, computeProofItemDigest, serializeAgentExecutionProof } from '../src/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const script = join(root, 'examples/check-batch-receipt.cjs');
const hash = (byte: string) => `0x${byte.repeat(32)}` as const;

describe('batch receipt CLI expected x402 hash', () => {
  const proof = {
    agentId: hash('11'), stateHash: hash('22'), computationEpoch: 1n,
    x402ReceiptHash: hash('ab'), zkProof: '0xabcd',
  } as const;
  const other = { ...proof, x402ReceiptHash: hash('cd') };
  const proofDigests = [proof, other].map(computeProofItemDigest);
  const commitment = computeBatchCommitment(proofDigests);
  let dir: string;

  beforeAll(() => {
    if (!existsSync(join(root, 'dist/index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: root });
    }
    dir = mkdtempSync(join(tmpdir(), 'kite-x402-'));
    writeFileSync(join(dir, 'receipt.json'), JSON.stringify({
      index: 0, proofDigests, proof: serializeAgentExecutionProof(proof),
    }));
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

  function run(...args: string[]) {
    return spawnSync(process.execPath, [script, 'receipt.json', commitment, ...args], {
      cwd: dir, encoding: 'utf8',
    });
  }

  it('keeps the original output for a matching hash regardless of hex case', () => {
    const original = run();
    const matching = run('--expected-receipt-hash', hash('AB'));
    expect(original.status).toBe(0);
    expect(matching.status).toBe(0);
    expect(matching.stdout).toBe(original.stdout);
  });

  it('rejects a valid receipt for another item in the same batch', () => {
    const result = run('--expected-receipt-hash', other.x402ReceiptHash);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr.trim()).toBe('Receipt check failed: x402 receipt hash mismatch');
  });

  it('rejects a malformed hash or a missing value', () => {
    const invalid = run('--expected-receipt-hash', '0xab');
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain('32-byte');
    expect(run('--expected-receipt-hash').status).toBe(2);
  });
});
