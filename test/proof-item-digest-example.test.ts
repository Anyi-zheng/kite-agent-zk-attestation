import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/proof-item-digest.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const sampleOutput = [
  'Item digest: 0xabd21a5525623067afb9a4df9e0c6920fd0b4b7c58927c27700350dbd4ab12ee',
  'Single-item batch commitment: 0x05c4ba814d5047d787c6a6777c816eb54df4899ba9ed48eea6bb690138b7d384',
  '',
].join('\n');

const fileOutput = [
  'Item digest: 0x523ecdabcdf7611f64281d7895d66e033e1715f1d8892a63c73d2dd4e7b13cc8',
  'Single-item batch commitment: 0x340e68ae90ff8566950f3a4ea1c894b1bd71f9a1261f49b2d4b0e060af8d951b',
  '',
].join('\n');

describe('proof-item-digest example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options or extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/proof-item-digest\.cjs/);

    for (const args of [['--unknown'], ['one.json', 'two.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/proof-item-digest\.cjs/);
    }
  });

  it('prints stable item digest and single-item commitment for the sample proof', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(sampleOutput);
  });

  it('restores a large JSON epoch string and ignores local timestamps', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-item-digest-'));
    try {
      const proofFile = join(dir, 'proof.json');
      writeFileSync(proofFile, JSON.stringify({
        agentId: '0x' + '44'.repeat(32),
        stateHash: '0x' + '55'.repeat(32),
        computationEpoch: '9007199254740993',
        x402ReceiptHash: '0x' + '66'.repeat(32),
        zkProof: '0x001122',
        timestamp: 1700000000000,
      }));
      const result = run([proofFile]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(fileOutput);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 with a clear message for unreadable or invalid proof JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-item-digest-'));
    try {
      const cases = [
        ['malformed.json', '{not json', /Unable to compute proof item digest:/],
        ['array.json', '[]', /proof must be a JSON object/],
        ['epoch.json', JSON.stringify({ computationEpoch: 42 }), /computationEpoch must be a positive decimal string/],
        ['zero.json', JSON.stringify({ computationEpoch: '0' }), /computationEpoch must be a positive decimal string/],
      ] as const;
      for (const [name, content, message] of cases) {
        const file = join(dir, name);
        writeFileSync(file, content);
        const result = run([file]);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(message);
      }
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(1);
      expect(missing.stderr).toMatch(/Unable to compute proof item digest:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
