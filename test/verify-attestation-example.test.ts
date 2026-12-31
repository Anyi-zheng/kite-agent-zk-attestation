import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

type ExampleReport = {
  network: string;
  agentId: string;
  digest: string;
  publicInputs: {
    agentId: string;
    stateHash: string;
    computationEpoch: string;
    x402ReceiptHash: string;
  };
  accepted: { valid: boolean; epoch: string };
  replay: { valid: boolean; reason: string };
  forgotten: boolean;
  lastAcceptedEpochAfterForget: string | null;
  acceptedAfterForget: { valid: boolean; epoch: string };
  schemaRejection: {
    valid: boolean;
    digest: string;
    agentId: string;
    epoch: string;
    reason: string;
  };
};

const require = createRequire(import.meta.url);
const script = fileURLToPath(new URL('../examples/verify-attestation.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentId = '0x' + 'aa'.repeat(32);
const zeroDigest = '0x' + '00'.repeat(32);

let runDemo: () => Promise<ExampleReport>;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

beforeAll(() => {
  if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
  }
  ({ runDemo } = require('../examples/verify-attestation.cjs') as {
    runDemo: () => Promise<ExampleReport>;
  });
});

describe('verify-attestation example', () => {
  it('accepts once, rejects replay, and reopens the epoch window after forgetAgent', async () => {
    const report = await runDemo();
    expect(report.network).toBe('Kite Testnet');
    expect(report.agentId).toBe(agentId);
    expect(report.digest).toMatch(/^0x[0-9a-f]{64}$/);
    expect(report.publicInputs).toEqual({
      agentId,
      stateHash: '0x' + 'bb'.repeat(32),
      computationEpoch: '1',
      x402ReceiptHash: '0x' + 'cc'.repeat(32),
    });
    expect(report.accepted).toEqual({ valid: true, epoch: '1' });
    expect(report.replay.valid).toBe(false);
    expect(report.replay.reason).toBe(
      'Epoch rollback or replay detected: current epoch 1 <= registered 1',
    );
    expect(report.forgotten).toBe(true);
    expect(report.lastAcceptedEpochAfterForget).toBeNull();
    expect(report.acceptedAfterForget).toEqual({ valid: true, epoch: '1' });
    expect(report.schemaRejection.valid).toBe(false);
    expect(report.schemaRejection.digest).toBe(zeroDigest);
    expect(report.schemaRejection.agentId).toBe(zeroDigest);
    expect(report.schemaRejection.epoch).toBe('0');
    expect(report.schemaRejection.reason).toBe(
      'Schema validation failed: agentId must be a 32-byte hex string (0x...)',
    );
  });

  it('prints the JSON report from the CLI', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout) as ExampleReport;
    expect(report.accepted.valid).toBe(true);
    expect(report.replay.valid).toBe(false);
    expect(report.acceptedAfterForget.valid).toBe(true);
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toBe('Usage: node examples/verify-attestation.cjs [-h | --help]\n');

    const shortHelp = run(['-h']);
    expect(shortHelp.status).toBe(0);
    expect(shortHelp.stdout).toBe(help.stdout);

    const bad = run(['unexpected']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toBe('Usage: node examples/verify-attestation.cjs [-h | --help]\n');
  });
});
