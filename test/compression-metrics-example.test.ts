import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/compression-metrics.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function sampleProof(computationEpoch: string, zkProof: string) {
  return {
    agentId: '0x' + '44'.repeat(32),
    stateHash: '0x' + '55'.repeat(32),
    computationEpoch,
    x402ReceiptHash: '0x' + '66'.repeat(32),
    zkProof,
  };
}

describe('compression metrics example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options', () => {
    for (const helpArg of ['-h', '--help']) {
      const help = run([helpArg]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/compression-metrics\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['first.json', 'second.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/compression-metrics\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('reports unchanged byte counts and zero recursion depth for the sample proofs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      proofCount: 2,
      originalByteLength: 37,
      compressedByteLength: 37,
      compressionRatio: 1,
      foldedRecursionDepth: 0,
    });
  });

  it('counts only zkProof bytes from a JSON proof file and ignores timestamps', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-compression-'));
    try {
      const input = join(dir, 'proofs.json');
      writeFileSync(input, JSON.stringify([
        { ...sampleProof('7', '0x1234'), timestamp: 1700000000 },
        sampleProof('8', '0x' + 'cd'.repeat(65)),
      ]));
      const result = run([input]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        proofCount: 2,
        originalByteLength: 67,
        compressedByteLength: 67,
        compressionRatio: 1,
        foldedRecursionDepth: 0,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports zero metrics for an empty proof array', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-compression-'));
    try {
      const input = join(dir, 'empty.json');
      writeFileSync(input, '[]');
      const result = run([input]);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        proofCount: 0,
        originalByteLength: 0,
        compressedByteLength: 0,
        compressionRatio: 1,
        foldedRecursionDepth: 0,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('distinguishes unreadable files from invalid proof payloads', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-compression-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read proofs');

      const malformedJson = join(dir, 'malformed.json');
      writeFileSync(malformedJson, '{not json');
      const malformed = run([malformedJson]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read proofs');

      const notArray = join(dir, 'object.json');
      writeFileSync(notArray, JSON.stringify(sampleProof('9', '0x12')));
      const objectResult = run([notArray]);
      expect(objectResult.status).toBe(1);
      expect(objectResult.stderr).toContain('proofs JSON must be an array');

      const badEpoch = join(dir, 'bad-epoch.json');
      writeFileSync(badEpoch, JSON.stringify([sampleProof('09', '0x12')]));
      const epochResult = run([badEpoch]);
      expect(epochResult.status).toBe(1);
      expect(epochResult.stderr).toContain('computationEpoch must be a canonical positive decimal string');

      const badProof = join(dir, 'bad-proof.json');
      writeFileSync(badProof, JSON.stringify([sampleProof('9', '0x1')]));
      const proofResult = run([badProof]);
      expect(proofResult.status).toBe(1);
      expect(proofResult.stderr).toContain('Compression metrics failed');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
