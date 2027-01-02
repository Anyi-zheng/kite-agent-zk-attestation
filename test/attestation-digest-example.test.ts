import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { encodePacked, keccak256, pad, toHex, type Hex } from 'viem';

const script = fileURLToPath(new URL('../examples/attestation-digest.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const digest = (byte: string): Hex => (`0x${byte.repeat(32)}`) as Hex;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('attestation digest example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/attestation-digest\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['one.json', 'two.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/attestation-digest\.cjs/);
    }
  });

  it('computes the documented sample digest and public inputs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const output = JSON.parse(result.stdout);
    const agentId = digest('11');
    const stateHash = digest('22');
    const receiptHash = digest('33');

    expect(output).toEqual({
      attestationDigest: '0xffdb07e2297a0fcce686f72f225c5cefe389f9fab25fe9db9b55d978322f0cad',
      publicInputs: [agentId, stateHash, pad(toHex(42n), { size: 32 }), receiptHash],
    });
    expect(output.attestationDigest).toBe(keccak256(encodePacked(
      ['bytes32', 'bytes32', 'uint256', 'bytes32'],
      [agentId, stateHash, 42n, receiptHash]
    )));
  });

  it('reads a JSON proof with an epoch above the safe integer range', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-digest-'));
    try {
      const proof = {
        agentId: digest('aa'),
        stateHash: digest('bb'),
        computationEpoch: '9007199254740993',
        x402ReceiptHash: digest('cc'),
        zkProof: '0xabcd',
        timestamp: 1_700_000_000,
      };
      const file = join(dir, 'proof.json');
      writeFileSync(file, JSON.stringify(proof));
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const output = JSON.parse(result.stdout);
      expect(output.attestationDigest).toBe(keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [proof.agentId as Hex, proof.stateHash as Hex, BigInt(proof.computationEpoch), proof.x402ReceiptHash as Hex]
      )));
      expect(output.publicInputs[2]).toBe(pad(toHex(BigInt(proof.computationEpoch)), { size: 32 }));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects unreadable or malformed proof files with distinct exit codes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-digest-'));
    try {
      const malformedJson = join(dir, 'malformed.json');
      writeFileSync(malformedJson, '{not json');
      const badJson = run([malformedJson]);
      expect(badJson.status).toBe(2);
      expect(badJson.stderr).toContain('Unable to read proof');

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read proof');

      for (const computationEpoch of ['042', '0', 42]) {
        const invalid = join(dir, 'invalid.json');
        writeFileSync(invalid, JSON.stringify({
          agentId: digest('11'),
          stateHash: digest('22'),
          computationEpoch,
          x402ReceiptHash: digest('33'),
          zkProof: '0x1234',
        }));
        const result = run([invalid]);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('computationEpoch must be a canonical positive decimal string');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
