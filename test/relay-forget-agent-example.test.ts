import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

type ExampleReport = {
  network: string;
  accepted: Array<{ agentId: string; valid: boolean; epoch: string }>;
  replayBeforeForget: { valid: boolean; reason: string };
  forgotA: boolean;
  forgotAAgain: boolean;
  afterForget: {
    knownAgents: string[];
    knownAgentCount: number;
    lastAcceptedEpochA: string | null;
    lastAcceptedEpochB: string | null;
  };
  replayAAfterForget: { valid: boolean; epoch: string };
  replayBAfterForget: { valid: boolean; reason: string };
};

const require = createRequire(import.meta.url);
const script = fileURLToPath(new URL('../examples/relay-forget-agent.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentA = '0x' + 'aa'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);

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
  ({ runDemo } = require('../examples/relay-forget-agent.cjs') as {
    runDemo: () => Promise<ExampleReport>;
  });
});

describe('relay forgetAgent example CLI', () => {
  it('forgets only the requested agent and reopens just its replay window', async () => {
    const report = await runDemo();

    expect(report.network).toBe('Kite Testnet');
    expect(report.accepted).toEqual([
      { agentId: agentA, valid: true, epoch: '3' },
      { agentId: agentB, valid: true, epoch: '5' },
    ]);
    expect(report.replayBeforeForget).toEqual({
      valid: false,
      reason: 'Epoch rollback or replay detected: current epoch 3 <= registered 3',
    });
    expect(report.forgotA).toBe(true);
    expect(report.forgotAAgain).toBe(false);
    expect(report.afterForget).toEqual({
      knownAgents: [agentB],
      knownAgentCount: 1,
      lastAcceptedEpochA: null,
      lastAcceptedEpochB: '5',
    });
    expect(report.replayAAfterForget).toEqual({ valid: true, epoch: '3' });
    expect(report.replayBAfterForget).toEqual({
      valid: false,
      reason: 'Epoch rollback or replay detected: current epoch 5 <= registered 5',
    });
  });

  it('prints usage for help and rejects unknown options without running', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout.trim()).toBe('Usage: node examples/relay-forget-agent.cjs [-h | --help]');
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr.trim()).toBe('Usage: node examples/relay-forget-agent.cjs [-h | --help]');
  });

  it('prints the demo report as JSON', async () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual(await runDemo());
  });
});
