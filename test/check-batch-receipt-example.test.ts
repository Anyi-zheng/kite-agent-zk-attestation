import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/check-batch-receipt.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const commitment = '0xda25a9481b7c98081d013006173b0670426e6d2a792dcdc8c6749d406ce92a09';
const receipt = {
  index: 1,
  proofDigests: [
    '0x' + '44'.repeat(32),
    '0x7dadd36fe8ca45fa9f9fddb7a01ea1ea1cf18cdb1a1bb792ba8d5bb0f2808c0a',
  ],
  proof: {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  },
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function checkSavedReceipt(value: unknown, trustedCommitment = commitment) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-receipt-'));
  try {
    const file = join(dir, 'receipt.json');
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
    return run([file, trustedCommitment]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('check-batch-receipt example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      spawnSync(npm, ['run', 'build'], { cwd: repoRoot, stdio: 'ignore' });
    }
  });

  it('checks the built-in sample receipt against its fixed commitment', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('Receipt matches the trusted batch at index 1.\n');
    expect(result.stderr).toBe('');
  });

  it('checks a saved receipt file against an uppercase trusted commitment', () => {
    const result = checkSavedReceipt(receipt, '0x' + commitment.slice(2).toUpperCase());
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('Receipt matches the trusted batch at index 1.\n');
    expect(result.stderr).toBe('');
  });

  it.each([
    ['wrong item index', { ...receipt, index: 0 }, /item digest mismatch/],
    ['reordered proof digests', { ...receipt, proofDigests: [...receipt.proofDigests].reverse() }, /batch commitment mismatch/],
    ['tampered proof field', { ...receipt, proof: { ...receipt.proof, stateHash: '0x' + '44'.repeat(32) } }, /item digest mismatch/],
    ['non-canonical epoch string', { ...receipt, proof: { ...receipt.proof, computationEpoch: '09007199254740993' } }, /positive decimal string/],
    ['epoch above uint256 range', { ...receipt, proof: { ...receipt.proof, computationEpoch: '9'.repeat(78) } }, /Invalid attestation proof/],
    ['malformed JSON', '{"index":', /Receipt check failed/],
  ])('exits 1 when the receipt has %s', (_label, value, pattern) => {
    const result = checkSavedReceipt(value);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Receipt check failed: /);
    expect(result.stderr).toMatch(pattern);
  });

  it('rejects an invalid trusted commitment and missing receipt files', () => {
    const badCommitment = checkSavedReceipt(receipt, '0x1234');
    expect(badCommitment.status).toBe(1);
    expect(badCommitment.stderr).toMatch(/expected a 32-byte trusted batch commitment/);

    const missing = run(['/nonexistent/kite-receipt.json', commitment]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/Receipt check failed/);
  });

  it.each([[['only-one-argument']], [['a', 'b', 'c']], [['']]])('prints usage for invalid argument count %j', (args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Usage: node examples\/check-batch-receipt\.cjs/);
  });
});
