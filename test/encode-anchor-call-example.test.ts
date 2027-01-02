import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeFunctionData, parseAbi } from 'viem';
import { KiteZKAttestationRelay, type AgentExecutionProof } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/encode-anchor-call.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const anchorAbi = parseAbi([
  'function anchorAttestation(bytes32 agentId, bytes32 stateHash, uint256 computationEpoch, bytes32 x402ReceiptHash, bytes zkProof) returns (bytes32)',
]);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function decodeCalldata(calldata: string) {
  const decoded = decodeFunctionData({ abi: anchorAbi, data: calldata as `0x${string}` });
  expect(decoded.functionName).toBe('anchorAttestation');
  const [agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof] = decoded.args;
  return { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof };
}

describe('encode-anchor-call example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects malformed arguments without output', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-anchor-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['a.json', 'b.json'], [''], ['--help', 'extra']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/encode-anchor-call\.cjs/);
    }
  });

  it('encodes the sample proof with a lossless epoch and matching digest/public inputs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const proof = {
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch: 9007199254740993n,
      x402ReceiptHash: '0x' + '33'.repeat(32),
      zkProof: '0x' + '44'.repeat(32),
    } as AgentExecutionProof;
    const relay = new KiteZKAttestationRelay();
    expect(report.agentId).toBe(proof.agentId);
    expect(report.attestationDigest).toBe(relay.computeAttestationDigest(proof));
    expect(report.publicInputs).toEqual(relay.generateVerifierPublicInputs(proof));
    const decoded = decodeCalldata(report.calldata);
    expect(decoded.agentId).toBe(proof.agentId);
    expect(decoded.stateHash).toBe(proof.stateHash);
    expect(decoded.computationEpoch).toBe(proof.computationEpoch);
    expect(decoded.x402ReceiptHash).toBe(proof.x402ReceiptHash);
    expect(decoded.zkProof).toBe(proof.zkProof);
  });

  it('encodes a proof file at the uint256 maximum and ignores metadata fields', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-encode-anchor-'));
    try {
      const maxEpoch = (2n ** 256n - 1n).toString();
      const proofFile = join(dir, 'proof.json');
      writeFileSync(proofFile, JSON.stringify({
        agentId: '0x' + 'aa'.repeat(32),
        stateHash: '0x' + 'bb'.repeat(32),
        computationEpoch: maxEpoch,
        x402ReceiptHash: '0x' + 'cc'.repeat(32),
        zkProof: '0x1234',
        timestamp: 1700000000,
        extra: 'ignored',
      }));
      const result = run([proofFile]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const report = JSON.parse(result.stdout);
      const decoded = decodeCalldata(report.calldata);
      expect(decoded.computationEpoch).toBe(2n ** 256n - 1n);
      expect(decoded.zkProof).toBe('0x1234');
      expect(report.publicInputs[2]).toBe('0x' + 'f'.repeat(64));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('distinguishes unreadable JSON from schema-invalid proof input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-encode-anchor-'));
    try {
      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run([malformedFile]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read proof');

      const invalidFile = join(dir, 'invalid.json');
      writeFileSync(invalidFile, JSON.stringify({
        agentId: '0x' + '11'.repeat(32),
        stateHash: '0x' + '22'.repeat(32),
        computationEpoch: '0100',
        x402ReceiptHash: '0x' + '33'.repeat(32),
        zkProof: '0x' + '44'.repeat(32),
      }));
      const invalid = run([invalidFile]);
      expect(invalid.status).toBe(2);
      expect(invalid.stdout).toBe('');
      expect(invalid.stderr).toContain('Invalid execution proof');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
