import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const script = fileURLToPath(new URL('../examples/relay-concurrent-verification.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const digest = (byte: string): Hex => `0x${byte.repeat(32)}` as Hex;
const agentA = digest('aa');
const agentB = digest('bb');

function proofFor(agentId: Hex, computationEpoch: bigint): AgentExecutionProof {
  return {
    agentId,
    stateHash: digest('22'),
    computationEpoch,
    x402ReceiptHash: digest('33'),
    zkProof: '0x1234',
  };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('relay concurrent verification example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/relay-concurrent-verification\.cjs/);
      expect(help.stderr).toBe('');
    }
    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/relay-concurrent-verification\.cjs/);
    expect(bad.stdout).toBe('');
  });

  it('resolves overlapping verifications out of order and reports the resulting cache', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const relay = new KiteZKAttestationRelay();
    const digestA2 = relay.computeAttestationDigest(proofFor(agentA, 2n));
    const digestA5 = relay.computeAttestationDigest(proofFor(agentA, 5n));
    const digestB3 = relay.computeAttestationDigest(proofFor(agentB, 3n));

    expect(JSON.parse(result.stdout)).toEqual({
      pending: {
        verifierEntered: 3,
        knownAgentCount: 0,
      },
      events: [
        {
          name: 'sameAgentHigherEpochAccepted',
          valid: true,
          agentId: agentA,
          epoch: '5',
          attestationDigest: digestA5,
        },
        {
          name: 'otherAgentAcceptedWhileLowerEpochPending',
          valid: true,
          agentId: agentB,
          epoch: '3',
          attestationDigest: digestB3,
        },
        {
          name: 'sameAgentLateLowerEpochRejected',
          valid: false,
          agentId: agentA,
          epoch: '2',
          attestationDigest: digestA2,
          rejectionReason: 'Epoch rollback or replay detected after verification',
        },
      ],
      cache: {
        knownAgentCount: 2,
        agentALastAcceptedEpoch: '5',
        agentBLastAcceptedEpoch: '3',
      },
      verifierEntryOrder: [
        { agentId: agentA, epoch: '2' },
        { agentId: agentA, epoch: '5' },
        { agentId: agentB, epoch: '3' },
      ],
    });
  });
});
