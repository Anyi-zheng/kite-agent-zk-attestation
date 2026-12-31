import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePacked, keccak256 } from 'viem';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/verify-proof-record.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const AGENT_ID = `0x${'11'.repeat(32)}` as const;
const STATE_HASH = `0x${'22'.repeat(32)}` as const;
const RECEIPT_HASH = `0x${'33'.repeat(32)}` as const;
const EPOCH = 9007199254740993n;

const proof = {
  agentId: AGENT_ID,
  stateHash: STATE_HASH,
  computationEpoch: EPOCH.toString(),
  x402ReceiptHash: RECEIPT_HASH,
  zkProof: '0xdeadbeef',
};

const record = {
  agentId: AGENT_ID,
  stateHash: STATE_HASH,
  computationEpoch: EPOCH.toString(),
  timestamp: '1700000000',
  attestor: `0x${'44'.repeat(20)}`,
  x402ReceiptHash: RECEIPT_HASH,
};

const expectedDigest = keccak256(encodePacked(
  ['bytes32', 'bytes32', 'uint256', 'bytes32'],
  [AGENT_ID, STATE_HASH, EPOCH, RECEIPT_HASH],
));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writePair(dir: string, name: string, value: unknown) {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(value));
  return file;
}

describe('verify-proof-record example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/verify-proof-record\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/verify-proof-record\.cjs/);
  });

  it('matches the sample proof to its record and rejects a tampered record', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(`Proof matches anchored record: ${expectedDigest}`);
    expect(result.stdout).toContain('Tampered record rejected: record.stateHash does not match proof.stateHash');
  });

  it('verifies a saved pair with mixed-case hex fields and an expected attestationHash', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-record-'));
    try {
      const mixedCaseRecord = {
        ...record,
        agentId: `0x${'11'.repeat(32).toUpperCase()}`,
        stateHash: `0x${'22'.repeat(32).toUpperCase()}`,
        x402ReceiptHash: `0x${'33'.repeat(32).toUpperCase()}`,
      };
      const validFile = writePair(dir, 'valid.json', {
        proof,
        record: mixedCaseRecord,
        attestationHash: expectedDigest,
      });
      const valid = run([validFile]);
      expect(valid.status).toBe(0);
      expect(valid.stderr).toBe('');
      expect(valid.stdout).toContain(`Proof matches anchored record: ${expectedDigest}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 1 when record fields, epoch, or expected attestationHash disagree', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-record-'));
    try {
      const wrongState = writePair(dir, 'wrong-state.json', {
        proof,
        record: { ...record, stateHash: `0x${'55'.repeat(32)}` },
      });
      const stateResult = run([wrongState]);
      expect(stateResult.status).toBe(1);
      expect(stateResult.stderr).toContain(
        'Proof/record verification failed: record.stateHash does not match proof.stateHash',
      );

      const wrongEpoch = writePair(dir, 'wrong-epoch.json', {
        proof,
        record: { ...record, computationEpoch: (EPOCH + 1n).toString() },
      });
      const epochResult = run([wrongEpoch]);
      expect(epochResult.status).toBe(1);
      expect(epochResult.stderr).toContain(
        'Proof/record verification failed: record.computationEpoch does not match proof.computationEpoch',
      );

      const wrongDigest = writePair(dir, 'wrong-digest.json', {
        proof,
        record,
        attestationHash: `0x${'66'.repeat(32)}`,
      });
      const digestResult = run([wrongDigest]);
      expect(digestResult.status).toBe(1);
      expect(digestResult.stderr).toContain(
        'Proof/record verification failed: attestationHash does not match the computed attestation digest',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 for unreadable JSON and exits 1 for malformed epochs or fields', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-record-'));
    try {
      const malformedFile = join(dir, 'malformed.json');
      writeFileSync(malformedFile, '{not json');
      const malformed = run([malformedFile]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Unable to read proof/record pair');

      const badEpoch = writePair(dir, 'bad-epoch.json', {
        proof: { ...proof, computationEpoch: '0100' },
        record,
      });
      const epochResult = run([badEpoch]);
      expect(epochResult.status).toBe(1);
      expect(epochResult.stderr).toContain(
        'Proof/record verification failed: proof.computationEpoch must be a canonical positive decimal string',
      );

      const badRecord = writePair(dir, 'bad-record.json', {
        proof,
        record: { ...record, agentId: 'not-hex' },
      });
      const recordResult = run([badRecord]);
      expect(recordResult.status).toBe(1);
      expect(recordResult.stderr).toContain(
        'Proof/record verification failed: record.agentId must be a 32-byte hex string',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
