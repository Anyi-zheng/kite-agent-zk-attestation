import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { KITE_TESTNET_CONFIG, KiteZKAttestationRelay, type AgentExecutionProof } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/verify-proof-binding.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);

const AGENT_ID = `0x${'11'.repeat(32)}` as const;
const STATE_HASH = `0x${'22'.repeat(32)}` as const;
const X402_RECEIPT_HASH = `0x${'44'.repeat(32)}` as const;

const sampleProof: AgentExecutionProof = {
  agentId: AGENT_ID,
  stateHash: STATE_HASH,
  computationEpoch: 7n,
  x402ReceiptHash: X402_RECEIPT_HASH,
  zkProof: '0xdeadbeef',
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('verify-proof-binding example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/verify-proof-binding\.cjs/);

    const bad = run(['--unexpected']);
    expect(bad.status).toBe(2);
    expect(bad.stdout).toBe('');
    expect(bad.stderr).toMatch(/^Usage: node examples\/verify-proof-binding\.cjs/);

    const extra = run(['extra']);
    expect(extra.status).toBe(2);
  });

  it('demonstrates public-input binding, literal-true verification, and fail-closed defaults', async () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);

    expect(report.expectedPublicInputs).toEqual([
      AGENT_ID,
      STATE_HASH,
      `0x${'0'.repeat(63)}7`,
      X402_RECEIPT_HASH,
    ]);
    expect(report.mismatchedProof).toEqual({
      valid: false,
      rejectionReason: 'Proof verification failed',
    });
    expect(report.cacheAfterMismatch).toEqual({
      knownAgentCount: 0,
      lastAcceptedEpoch: null,
    });

    const expectedDigest = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG)
      .computeAttestationDigest(sampleProof);
    expect(report.acceptedProof).toEqual({
      valid: true,
      epoch: '7',
      attestationDigest: expectedDigest,
    });
    expect(report.cacheAfterAccept).toEqual({
      knownAgentCount: 1,
      lastAcceptedEpoch: '7',
    });
    expect(report.nonLiteralTrueResult).toEqual({
      valid: false,
      rejectionReason: 'Proof verification failed',
    });
    expect(report.missingVerifierResult.valid).toBe(false);
    expect(report.missingVerifierResult.rejectionReason).toContain('No proof verifier configured');
  });

  it('exports the offline demo helper for programmatic use', async () => {
    const example = require('../examples/verify-proof-binding.cjs');
    expect(example.EXPECTED_PUBLIC_INPUTS).toHaveLength(4);
    const report = await example.runBindingDemo();
    expect(report.acceptedProof.valid).toBe(true);
    expect(report.mismatchedProof.valid).toBe(false);
  });
});
