import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/pruner-agent-report.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const agentA = '0x' + 'aa'.repeat(32);
const agentAUpper = '0x' + 'AA'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);
const untrackedAgent = '0x' + 'cc'.repeat(32);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('pruner agent report example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments without output', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/pruner-agent-report\.cjs/);
      expect(help.stderr).toBe('');
    }

    for (const args of [['--unknown'], [agentA, agentB], [''], ['0x1234']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr.length).toBeGreaterThan(0);
    }
  });

  it('prints all records with lowercased tracked agents and lossless decimal epochs', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    expect(report.recordCount).toBe(3);
    expect(report.trackedAgents).toEqual([agentA, agentB]);
    expect(report.records.map((entry: { agentId: string }) => entry.agentId))
      .toEqual([agentAUpper, agentB, agentA]);
    expect(report.records.map((entry: { epoch: string }) => entry.epoch))
      .toEqual(['9007199254740992', '1', '9007199254740993']);
    expect(BigInt(report.records[2].epoch)).toBe(9007199254740993n);
  });

  it('filters records by agent id case-insensitively and reports unknown agents as empty', () => {
    for (const query of [agentA, agentAUpper]) {
      const result = run([query]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const report = JSON.parse(result.stdout);
      expect(report.agentId).toBe(query);
      expect(report.records.map((entry: { agentId: string }) => entry.agentId)).toEqual([agentAUpper, agentA]);
    }

    const busy = run([agentB]);
    expect(busy.status).toBe(0);
    expect(JSON.parse(busy.stdout).records).toHaveLength(1);

    const empty = run([untrackedAgent]);
    expect(empty.status).toBe(0);
    expect(JSON.parse(empty.stdout).records).toEqual([]);
  });
});
