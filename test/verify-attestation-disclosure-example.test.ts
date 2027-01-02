import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AgentExecutionProofSchema,
  AgentStateTree,
  KiteZKAttestationRelay,
} from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-attestation-disclosure.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withTempJson(value: unknown, fn: (file: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-attestation-disclosure-'));
  try {
    const file = join(dir, 'disclosure.json');
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const actions = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}`);
const tree = new AgentStateTree(actions);
const sampleProof = {
  agentId: `0x${'aa'.repeat(32)}`,
  stateHash: tree.getRoot(),
  computationEpoch: 3n,
  x402ReceiptHash: `0x${'bb'.repeat(32)}`,
  zkProof: '0x1234',
};

function sampleInput(index = 1) {
  return {
    proof: {
      ...sampleProof,
      computationEpoch: sampleProof.computationEpoch.toString(),
    },
    action: actions[index],
    path: tree.getInclusionPath(index),
  };
}

describe('verify-attestation-disclosure example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/verify-attestation-disclosure\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/verify-attestation-disclosure\.cjs/);
    }
  });

  it('verifies the built-in sample and reports digest and public inputs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const parsed = JSON.parse(result.stdout);
    expect(parsed).toMatchObject({
      verified: true,
      agentId: sampleProof.agentId,
      computationEpoch: '3',
      stateHash: sampleProof.stateHash,
      action: actions[1],
    });
    const relay = new KiteZKAttestationRelay();
    expect(parsed.attestationDigest).toBe(relay.computeAttestationDigest(sampleProof));
    expect(parsed.publicInputs).toEqual(relay.generateVerifierPublicInputs(sampleProof));
  });

  it('verifies a disclosure for each leaf in a JSON file', () => {
    for (const index of [0, 1, 2]) {
      withTempJson(sampleInput(index), (file) => {
        const result = run([file]);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        const parsed = JSON.parse(result.stdout);
        expect(parsed.verified).toBe(true);
        expect(parsed.action).toBe(actions[index]);
        expect(parsed.stateHash).toBe(tree.getRoot());
        expect(parsed.publicInputs[0]).toBe(sampleProof.agentId);
        expect(parsed.publicInputs[1]).toBe(sampleProof.stateHash);
        expect(parsed.publicInputs[3]).toBe(sampleProof.x402ReceiptHash);
      });
    }
  });

  it('accepts mixed-case hex in the disclosure path and proof stateHash', () => {
    const input = sampleInput(2);
    input.path = tree.getInclusionPath(2).map((step) => ({
      hash: step.hash.toUpperCase().replace('0X', '0x'),
      position: step.position,
    }));
    input.proof.stateHash = tree.getRoot().toUpperCase().replace('0X', '0x');
    withTempJson(input, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).stateHash).toBe(input.proof.stateHash);
    });
  });

  it('rejects a tampered action or path with exit code 1', () => {
    const tamperedAction = sampleInput(1);
    tamperedAction.action = `0x${'44'.repeat(32)}`;
    withTempJson(tamperedAction, (file) => {
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/Disclosure does not match proof stateHash/);
    });

    const tamperedPath = sampleInput(1);
    tamperedPath.path = tamperedPath.path.map((step) => ({ ...step, hash: `0x${'55'.repeat(32)}` }));
    withTempJson(tamperedPath, (file) => {
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/Disclosure does not match proof stateHash/);
    });
  });

  it.each([
    ['invalid JSON', '{'],
    ['non-object JSON', '[]'],
    ['missing proof', { action: actions[1], path: tree.getInclusionPath(1) }],
    ['non-object proof', { proof: [], action: actions[1], path: tree.getInclusionPath(1) }],
    ['numeric epoch', { ...sampleInput(), proof: { ...sampleProof, computationEpoch: 3 } }],
    ['non-canonical epoch', { ...sampleInput(), proof: { ...sampleProof, computationEpoch: '03' } }],
    ['missing action', { ...sampleInput(), action: undefined }],
    ['non-hex action', { ...sampleInput(), action: '0x1234' }],
    ['non-array path', { ...sampleInput(), path: 'left' }],
    ['bad path step', { ...sampleInput(), path: [{ hash: actions[0], position: 'up' }] }],
    ['bad path hash', { ...sampleInput(), path: [{ hash: '0x12', position: 'left' }] }],
  ])('rejects %s with exit code 2', (_name, value) => {
    withTempJson(value, (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).not.toBe('');
    });
  });

  it('rejects a proof that fails schema validation', () => {
    const input = sampleInput();
    input.proof.zkProof = '0x123';
    withTempJson(input, (file) => {
      const result = run([file]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/Invalid attestation proof: zkProof:/);
    });
    expect(AgentExecutionProofSchema.safeParse(sampleProof).success).toBe(true);
  });
});
