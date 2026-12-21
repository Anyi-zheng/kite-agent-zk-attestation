import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureExampleBuild } from './helpers/ensure-example-build.js';

const previewScript = fileURLToPath(new URL('../examples/preview-pruning.cjs', import.meta.url));
const receiptScript = fileURLToPath(new URL('../examples/check-batch-receipt.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentId = '0x' + '11'.repeat(32);
const trustedCommitment = '0xda25a9481b7c98081d013006173b0670426e6d2a792dcdc8c6749d406ce92a09';
const sampleReceipt = {
  index: 1,
  proofDigests: [
    '0x' + '44'.repeat(32),
    '0x7dadd36fe8ca45fa9f9fddb7a01ea1ea1cf18cdb1a1bb792ba8d5bb0f2808c0a',
  ],
  proof: {
    agentId,
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  },
};

function run(script: string, args: string[] = [], cwd = repoRoot) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

beforeAll(() => {
  ensureExampleBuild();
});

describe('example CLI output behavior', () => {
  it('prints the same preview JSON to stdout with a decimal epoch string', () => {
    const result = run(previewScript);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout.endsWith('\n')).toBe(true);
    const report = JSON.parse(result.stdout);
    expect(report).toEqual({
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId, epoch: '9007199254740993' }],
    });
    expect(BigInt(report.prunedEpochs[0].epoch)).toBe(9007199254740993n);
  });

  it('replaces an existing output path with spaces and supports a ./-prefixed filename', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-example-preview-'));
    try {
      const expected = run(previewScript).stdout;
      const spacedPath = join(dir, 'monthly preview.json');
      writeFileSync(spacedPath, 'old contents');
      const spaced = run(previewScript, [spacedPath], dir);
      expect(spaced.status).toBe(0);
      expect(spaced.stderr).toBe('');
      expect(readFileSync(spacedPath, 'utf8')).toBe(expected);

      const dash = run(previewScript, ['./-preview.json'], dir);
      expect(dash.status).toBe(0);
      expect(dash.stderr).toBe('');
      expect(readFileSync(join(dir, '-preview.json'), 'utf8')).toBe(expected);

      const bareDash = run(previewScript, ['-preview.json'], dir);
      expect(bareDash.status).toBe(2);
      expect(bareDash.stderr).toMatch(/^Usage: node examples\/preview-pruning\.cjs/);
      expect(existsSync(join(dir, '-preview.json'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('checks the built-in receipt and exits 1 when a saved receipt is altered', () => {
    const builtIn = run(receiptScript);
    expect(builtIn.status).toBe(0);
    expect(builtIn.stderr).toBe('');
    expect(builtIn.stdout).toBe('Receipt matches the trusted batch at index 1.\n');

    const dir = mkdtempSync(join(tmpdir(), 'kite-example-receipt-'));
    try {
      const validFile = join(dir, 'receipt.json');
      writeFileSync(validFile, JSON.stringify(sampleReceipt));
      const valid = run(receiptScript, [validFile, trustedCommitment]);
      expect(valid.status).toBe(0);
      expect(valid.stdout).toBe('Receipt matches the trusted batch at index 1.\n');

      const wrongIndexFile = join(dir, 'wrong-index.json');
      writeFileSync(wrongIndexFile, JSON.stringify({ ...sampleReceipt, index: 0 }));
      const wrongIndex = run(receiptScript, [wrongIndexFile, trustedCommitment]);
      expect(wrongIndex.status).toBe(1);
      expect(wrongIndex.stderr).toContain('item digest mismatch');

      const reversedFile = join(dir, 'reversed.json');
      writeFileSync(reversedFile, JSON.stringify({
        ...sampleReceipt,
        proofDigests: [...sampleReceipt.proofDigests].reverse(),
      }));
      const reversed = run(receiptScript, [reversedFile, trustedCommitment]);
      expect(reversed.status).toBe(1);
      expect(reversed.stderr).toContain('batch commitment mismatch');

      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run(receiptScript, [malformedFile, trustedCommitment]);
      expect(malformed.status).toBe(1);
      expect(malformed.stderr).toContain('Receipt check failed:');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects wrong argument counts for the receipt example with exit code 2', () => {
    for (const args of [['receipt.json'], ['receipt.json', trustedCommitment, 'extra']]) {
      const result = run(receiptScript, args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/check-batch-receipt\.cjs/);
    }
  });
});
