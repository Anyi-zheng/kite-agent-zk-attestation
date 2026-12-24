import { describe, expect, it } from 'vitest';
import recordActiveSession, {
  validateSessionHealth,
  type ActiveSessionHeartbeat,
} from '../src/modules/active_telemetry_20261128_213839.js';

const healthy = (overrides: { healthScore?: unknown; latencyMs?: unknown; activeChannels?: unknown } = {}): ActiveSessionHeartbeat =>
  ({
    sessionId: 'sess-test',
    account: 'Anyi-zheng',
    timestamp: '2026-11-28T21:38:41.374702+08:00',
    metrics: {
      healthScore: 99.8,
      latencyMs: 50,
      activeChannels: 4,
      ...overrides,
    },
  }) as ActiveSessionHeartbeat;

describe('validateSessionHealth in the 20261128 telemetry module', () => {
  it('accepts the recorded heartbeat and the inclusive health boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(recordActiveSession().sessionId).toBe('sess-20261128-213839');
    expect(validateSessionHealth(healthy())).toBe(true);
    expect(validateSessionHealth(healthy({ healthScore: 90, activeChannels: 1 }))).toBe(true);
  });

  it.each([89.999, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '99', null])(
    'rejects invalid healthScore %s',
    (healthScore) => {
      expect(validateSessionHealth(healthy({ healthScore }))).toBe(false);
    }
  );

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '4', null])(
    'rejects invalid activeChannels %s',
    (activeChannels) => {
      expect(validateSessionHealth(healthy({ activeChannels }))).toBe(false);
    }
  );

  it.each([-1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '50', null, undefined])(
    'rejects invalid latencyMs %s',
    (latencyMs) => {
      expect(validateSessionHealth(healthy({ latencyMs }))).toBe(false);
    }
  );

  it('accepts zero latency at the inclusive boundary', () => {
    expect(validateSessionHealth(healthy({ latencyMs: 0 }))).toBe(true);
    expect(validateSessionHealth(healthy({ latencyMs: 42 }))).toBe(true);
  });

  it.each([null, undefined, {}, [], { metrics: null }, { metrics: [] }, { metrics: 'healthy' }])(
    'returns false instead of throwing for malformed input %j',
    (input) => {
      expect(validateSessionHealth(input as never)).toBe(false);
    }
  );
});
