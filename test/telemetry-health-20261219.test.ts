import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261219_102256.js';

const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-19T10:22:58.186736+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

describe('validateSessionHealth in the 20261219 telemetry module', () => {
  it('accepts the recorded heartbeat and the inclusive health boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(validateSessionHealth(heartbeat(99.8, 4))).toBe(true);
    expect(validateSessionHealth(heartbeat(90, 1))).toBe(true);
  });

  it('rejects scores below 90 and non-positive channels', () => {
    expect(validateSessionHealth(heartbeat(89.999, 1))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, 0))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, -1))).toBe(false);
  });

  it('returns false for malformed inputs instead of throwing or coercing values', () => {
    for (const input of [
      null,
      undefined,
      {},
      [],
      { metrics: null },
      { metrics: [] },
      { metrics: 'healthy' },
      heartbeat('95', 4),
      heartbeat(95, '4'),
      heartbeat(true, 1),
    ]) {
      expect(validateSessionHealth(input as never)).toBe(false);
    }
  });

  it('rejects non-finite numeric metrics', () => {
    expect(validateSessionHealth(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, Number.NaN))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
  });
});
