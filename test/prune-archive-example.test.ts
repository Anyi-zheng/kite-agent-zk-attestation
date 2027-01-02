import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { AttestationPrunerDaemon } from '../src/index.js';

const require = createRequire(import.meta.url);
const { pruneArchive } = require('../examples/prune-archive.cjs');
const script = fileURLToPath(new URL('../examples/prune-archive.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const AGENT_A = '0x' + '11'.repeat(32);
const AGENT_B = '0x' + '22'.repeat(32);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('archive prune example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown options without running', () => {
    for (const flag of ['--help', '-h']) {
      const result = run([flag]);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^Usage: node examples\/prune-archive\.cjs/);
      expect(result.stderr).toBe('');
    }

    for (const args of [['--unknown'], ['one.json', 'two.json']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/prune-archive\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('prunes the deterministic sample and reports capacity eviction', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const output = JSON.parse(result.stdout);

    const expectedReport = {
      scannedCount: 3,
      prunedCount: 1,
      retainedCount: 2,
      prunedEpochs: [{ agentId: AGENT_A, epoch: '1' }],
    };
    expect(output.preview).toEqual(expectedReport);
    expect(output.prune).toEqual(expectedReport);
    // The fourth sample record was evicted by capacity on ingestion.
    expect(output.retained.map((entry: { agentId: string; epoch: string }) => [entry.agentId, entry.epoch]))
      .toEqual([[AGENT_B, '2'], [AGENT_A, '3']]);
    expect(output.trackedAgents).toEqual([AGENT_A, AGENT_B]);
  });

  it('accepts an archive JSON file and preserves decimal epochs beyond safe integers', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-prune-'));
    try {
      const archive = {
        defaultMaxAgeMs: 1000,
        maxRetainedCapacity: 3,
        entries: [
          { agentId: AGENT_A, epoch: '9007199254740993', anchoredTimestamp: 100, attestationDigest: '0x' + 'a1'.repeat(32) },
          { agentId: AGENT_B, epoch: '9007199254740994', anchoredTimestamp: 200, attestationDigest: '0x' + 'b2'.repeat(32) },
          { agentId: AGENT_A, epoch: '9007199254740995', anchoredTimestamp: 300, attestationDigest: '0x' + 'a3'.repeat(32) },
        ],
        filter: {
          maxAgeMs: Number.MAX_SAFE_INTEGER,
          retentionEpochThreshold: '9007199254740994',
          targetAgentIds: [AGENT_A],
        },
      };
      const file = join(dir, 'archive.json');
      writeFileSync(file, JSON.stringify(archive));
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const output = JSON.parse(result.stdout);
      expect(output.prune.prunedEpochs).toEqual([{ agentId: AGENT_A, epoch: '9007199254740993' }]);
      expect(output.retained.map((entry: { epoch: string }) => entry.epoch))
        .toEqual(['9007199254740994', '9007199254740995']);

      const direct = pruneArchive(archive, AttestationPrunerDaemon);
      expect(direct.prune.prunedEpochs).toEqual([
        { agentId: AGENT_A, epoch: 9007199254740993n },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports malformed input without writing JSON output', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-prune-bad-'));
    try {
      const badJson = join(dir, 'bad.json');
      writeFileSync(badJson, '{not json');
      const unreadable = run([badJson]);
      expect(unreadable.status).toBe(2);
      expect(unreadable.stdout).toBe('');
      expect(unreadable.stderr).toContain('Unable to read archive');

      const badArchive = join(dir, 'bad-archive.json');
      writeFileSync(badArchive, JSON.stringify({
        entries: [{ agentId: AGENT_A, epoch: '0', anchoredTimestamp: 1, attestationDigest: '0x' + 'aa'.repeat(32) }],
      }));
      const invalid = run([badArchive]);
      expect(invalid.status).toBe(1);
      expect(invalid.stdout).toBe('');
      expect(invalid.stderr).toContain('Unable to prune archive');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
