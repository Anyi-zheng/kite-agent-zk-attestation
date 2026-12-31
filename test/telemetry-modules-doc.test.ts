import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as telemetry20261215 from '../src/modules/active_telemetry_20261215_143950.js';
import * as telemetry20261216 from '../src/modules/active_telemetry_20261216_144523.js';
import * as telemetry20261217 from '../src/modules/active_telemetry_20261217_145324.js';

const doc = readFileSync(fileURLToPath(new URL('../docs/telemetry-modules.md', import.meta.url)), 'utf8');

const modules = [telemetry20261215, telemetry20261216, telemetry20261217];

describe('telemetry modules documentation', () => {
  it('documents the module naming pattern and exported helpers', () => {
    expect(doc).toContain('active_telemetry_YYYYMMDD_HHMMSS');
    expect(doc).toContain('recordActiveSession');
    expect(doc).toContain('validateSessionHealth');
    expect(doc).toContain('ActiveSessionHeartbeat');
    expect(doc).toContain('metrics');
  });

  it.each(modules.map((mod, index) => [index, mod] as const))(
    'recordActiveSession sample for module %i matches the documented shape',
    (_index, mod) => {
      const heartbeat = mod.recordActiveSession();
      expect(mod.default).toBe(mod.recordActiveSession);
      expect(heartbeat.sessionId).toMatch(/^sess-\d{8}-\d{6}$/);
      expect(typeof heartbeat.account).toBe('string');
      expect(new Date(heartbeat.timestamp).toString()).not.toBe('Invalid Date');
      expect(heartbeat.metrics.healthScore).toBe(99.8);
      expect(heartbeat.metrics.latencyMs).toBeGreaterThanOrEqual(40);
      expect(heartbeat.metrics.latencyMs).toBeLessThan(100);
      expect(heartbeat.metrics.activeChannels).toBe(4);
      expect(mod.validateSessionHealth(heartbeat)).toBe(true);
    },
  );

  it.each(modules.map((mod, index) => [index, mod] as const))(
    'validateSessionHealth boundary for module %i matches the documented contract',
    (_index, mod) => {
      const heartbeat = mod.recordActiveSession();
      const withMetrics = (healthScore: number, activeChannels: number) => ({
        ...heartbeat,
        metrics: { ...heartbeat.metrics, healthScore, activeChannels },
      });

      expect(mod.validateSessionHealth(withMetrics(90, 1))).toBe(true);
      expect(mod.validateSessionHealth(withMetrics(89.999, 1))).toBe(false);
      expect(mod.validateSessionHealth(withMetrics(90, 0))).toBe(false);
      expect(mod.validateSessionHealth(withMetrics(90, -1))).toBe(false);
    },
  );
});
