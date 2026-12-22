import { describe, expect, it } from 'vitest';
import recordActiveSession, {
  validateSessionHealth,
  type ActiveSessionHeartbeat,
} from '../src/modules/active_telemetry_20261118_201046.js';

const healthy = (): ActiveSessionHeartbeat => ({
  sessionId: 'sess-test',
  account: 'test-account',
  timestamp: '2026-11-18T20:10:46+08:00',
  metrics: { healthScore: 99.8, latencyMs: 50, activeChannels: 4 },
});

describe('legacy telemetry session health (20261118)', () => {
  it('accepts the generated heartbeat and the inclusive health boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(recordActiveSession().sessionId).toBe('sess-20261118-201046');
    expect(validateSessionHealth({ ...healthy(), metrics: { ...healthy().metrics, healthScore: 90, activeChannels: 1 } })).toBe(true);
  });

  it.each([89.999, -1, Number.NaN, Number.POSITIVE_INFINITY, '99' as unknown as number])(
    'rejects invalid healthScore %s',
    (healthScore) => {
      const hb = healthy();
      hb.metrics.healthScore = healthScore;
      expect(validateSessionHealth(hb)).toBe(false);
    }
  );

  it.each([0, -1, 1.5, Number.NaN, '4' as unknown as number])(
    'rejects invalid activeChannels %s',
    (activeChannels) => {
      const hb = healthy();
      hb.metrics.activeChannels = activeChannels;
      expect(validateSessionHealth(hb)).toBe(false);
    }
  );

  it.each([null, undefined, {}, { metrics: null }, { metrics: 'bad' }])(
    'returns false instead of throwing for malformed input %j',
    (input) => {
      expect(validateSessionHealth(input as never)).toBe(false);
    }
  );

  it('rejects arrays masquerading as heartbeat or metrics objects', () => {
    const arrayHeartbeat = Object.assign([], { metrics: healthy().metrics });
    const arrayMetrics = Object.assign([], healthy().metrics);
    expect(validateSessionHealth(arrayHeartbeat as never)).toBe(false);
    expect(validateSessionHealth({ ...healthy(), metrics: arrayMetrics } as never)).toBe(false);
  });
});
