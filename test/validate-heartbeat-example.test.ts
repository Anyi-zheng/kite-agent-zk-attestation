import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { loadLatestTelemetryModule } = require('../examples/validate-heartbeat.cjs');
const script = fileURLToPath(new URL('../examples/validate-heartbeat.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function hasBuiltTelemetry() {
  const dir = join(repoRoot, 'dist', 'modules');
  return existsSync(join(repoRoot, 'dist', 'index.js'))
    && existsSync(dir)
    && readdirSync(dir).some((name) => /^active_telemetry_\d{8}_\d{6}\.js$/.test(name));
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('validate-heartbeat example CLI', () => {
  beforeAll(() => {
    if (!hasBuiltTelemetry()) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('selects the newest generated telemetry module by timestamp', () => {
    const root = mkdtempSync(join(tmpdir(), 'kite-telemetry-module-'));
    try {
      const modules = join(root, 'modules');
      mkdirSync(modules);
      writeFileSync(join(modules, 'active_telemetry_20260101_000000.js'),
        'module.exports = { validateSessionHealth: () => true, marker: "older" };');
      writeFileSync(join(modules, 'active_telemetry_20260102_000000.js'),
        'module.exports = { validateSessionHealth: () => false, marker: "newest" };');
      writeFileSync(join(modules, 'README.md'), 'not a module');

      expect(loadLatestTelemetryModule(root).marker).toBe('newest');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports missing build output clearly', () => {
    const root = mkdtempSync(join(tmpdir(), 'kite-telemetry-missing-'));
    try {
      expect(() => loadLatestTelemetryModule(root))
        .toThrow(/Built telemetry modules not found in dist\/.*Run "npm run build" first/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('prints usage for help and rejects unknown options', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/validate-heartbeat\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/validate-heartbeat\.cjs/);
  });

  it('validates the generated sample heartbeat without arguments', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Sample heartbeat is healthy.');
  });

  it('exits 0 for healthy JSON, 1 for unhealthy JSON, and 2 for unreadable input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-heartbeat-'));
    try {
      const healthy = join(dir, 'healthy.json');
      writeFileSync(healthy, JSON.stringify({
        sessionId: 'sess-example',
        account: 'Anyi-zheng',
        timestamp: '2026-12-28T00:00:00+08:00',
        metrics: { healthScore: 99.8, latencyMs: 42, activeChannels: 2 },
      }));
      const valid = run([healthy]);
      expect(valid.status).toBe(0);
      expect(valid.stdout).toContain('Heartbeat is healthy.');
      expect(valid.stderr).toBe('');

      const unhealthy = join(dir, 'unhealthy.json');
      writeFileSync(unhealthy, JSON.stringify({
        metrics: { healthScore: 50, activeChannels: 2 },
      }));
      const invalid = run([unhealthy]);
      expect(invalid.status).toBe(1);
      expect(invalid.stderr).toContain('Heartbeat failed session health validation');

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const broken = run([malformed]);
      expect(broken.status).toBe(2);
      expect(broken.stderr).toContain('Unable to read heartbeat JSON');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
