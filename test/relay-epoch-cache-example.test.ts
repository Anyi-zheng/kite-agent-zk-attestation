import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

type ExampleReport = {
  network: string;
  accepted: Array<{ agentId: string; valid: boolean; epoch: string }>;
  knownAgents: string[];
  knownAgentCount: number;
  lastAcceptedEpochs: Record<string, string>;
  replayBeforeClear: { valid: boolean; reason: string };
  afterClear: {
    knownAgents: string[];
    knownAgentCount: number;
    lastAcceptedEpochA: string | null;
  };
  replayAfterClear: { valid: boolean; epoch: string };
};

const require = createRequire(import.meta.url);
const script = fileURLToPath(new URL('../examples/relay-epoch-cache.cjs', import.meta.url));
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
  ({ runDemo } = require('../examples/relay-epoch-cache.cjs') as {
    runDemo: () => Promise<ExampleReport>;
  });
});

describe('relay epoch cache example', () => {
  it('lists lowercase agents in acceptance order and reopens replay after clearKnownEpochs', async () => {
    const report = await runDemo();

    expect(report.network).toBe('Kite Testnet');
    expect(report.accepted).toEqual([
      { agentId: agentA, valid: true, epoch: '3' },
      { agentId: agentB, valid: true, epoch: '5' },
    ]);
    expect(report.knownAgents).toEqual([agentA, agentB]);
    expect(report.knownAgentCount).toBe(2);
    expect(report.lastAcceptedEpochs).toEqual({ [agentA]: '3', [agentB]: '5' });
    expect(report.replayBeforeClear.valid).toBe(false);
    expect(report.replayBeforeClear.reason).toBe(
      'Epoch rollback or replay detected: current epoch 3 <= registered 3',
    );
    expect(report.afterClear).toEqual({
      knownAgents: [],
      knownAgentCount: 0,
      lastAcceptedEpochA: null,
    });
    expect(report.replayAfterClear).toEqual({ valid: true, epoch: '3' });
  });

  it('prints usage for help and rejects unexpected arguments', () => {
    for (const option of ['--help', '-h']) {
      const help = run([option]);
      expect(help.status).toBe(0);
      expect(help.stderr).toBe('');
      expect(help.stdout).toBe('Usage: node examples/relay-epoch-cache.cjs [-h | --help]\n');
    }
    for (const args of [['--unknown'], ['a', 'b']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/relay-epoch-cache\.cjs/);
    }
  });

  it('prints the JSON report from the CLI', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout) as ExampleReport;
    expect(report.knownAgentCount).toBe(2);
    expect(report.afterClear.knownAgentCount).toBe(0);
    expect(report.replayBeforeClear.valid).toBe(false);
    expect(report.replayAfterClear.valid).toBe(true);
  });
});
