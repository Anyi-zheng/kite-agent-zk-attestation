import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261218_144421.js';

const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-18T14:44:23.229035+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

describe('validateSessionHealth in the 20261218 telemetry module', () => {
  it('accepts the recorded heartbeat and the inclusive health boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(validateSessionHealth(heartbeat(90, 1))).toBe(true);
  });

  it('rejects scores below 90 and non-positive channels', () => {
    expect(validateSessionHealth(heartbeat(89.999, 1))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, 0))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, -1))).toBe(false);
  });

  it('rejects negative health scores and fractional channel counts', () => {
    expect(validateSessionHealth(heartbeat(-1, 1))).toBe(false);
    expect(validateSessionHealth(heartbeat(-90, 1))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, 0.5))).toBe(false);
  });

  it('returns false for malformed inputs instead of throwing or coercing strings', () => {
    for (const input of [
      null,
      undefined,
      {},
      [],
      { metrics: null },
      { metrics: [] },
      heartbeat('95', 4),
      heartbeat(95, '4'),
    ]) {
      expect(validateSessionHealth(input as never)).toBe(false);
    }
  });

  it('rejects non-finite numeric metrics', () => {
    expect(validateSessionHealth(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
  });

  it('rejects fractional activeChannels values', () => {
    expect(validateSessionHealth(heartbeat(95, 1.5))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, 0.5))).toBe(false);
  });
});
