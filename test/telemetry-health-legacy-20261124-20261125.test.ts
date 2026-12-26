import { describe, expect, it } from 'vitest';
import record20261124, {
  validateSessionHealth as validate20261124,
  type ActiveSessionHeartbeat as Heartbeat20261124,
} from '../src/modules/active_telemetry_20261124_145603.js';
import record20261125, {
  validateSessionHealth as validate20261125,
  type ActiveSessionHeartbeat as Heartbeat20261125,
} from '../src/modules/active_telemetry_20261125_105942.js';

type Heartbeat = Heartbeat20261124 | Heartbeat20261125;

const healthy = (): Heartbeat => ({
  sessionId: 'sess-test',
  account: 'test-account',
  timestamp: '2026-11-24T14:56:06+08:00',
  metrics: { healthScore: 99.8, latencyMs: 50, activeChannels: 4 },
});

const modules = [
  ['20261124', record20261124, validate20261124, 'sess-20261124-145603'],
  ['20261125', record20261125, validate20261125, 'sess-20261125-105942'],
] as const;

describe.each(modules)('legacy telemetry session health (%s)', (_label, record, validate, sessionId) => {
  it('accepts the generated heartbeat and the inclusive health boundary', () => {
    expect(validate(record())).toBe(true);
    expect(record().sessionId).toBe(sessionId);
    expect(validate({ ...healthy(), metrics: { ...healthy().metrics, healthScore: 90, activeChannels: 1 } } as never)).toBe(true);
  });

  it.each([89.999, -1, Number.NaN, Number.POSITIVE_INFINITY, '99' as unknown as number])(
    'rejects invalid healthScore %s',
    (healthScore) => {
      const hb = healthy() as { metrics: { healthScore: number } };
      hb.metrics.healthScore = healthScore;
      expect(validate(hb as never)).toBe(false);
    }
  );

  it.each([0, -1, 1.5, Number.NaN, '4' as unknown as number])(
    'rejects invalid activeChannels %s',
    (activeChannels) => {
      const hb = healthy() as { metrics: { activeChannels: number } };
      hb.metrics.activeChannels = activeChannels;
      expect(validate(hb as never)).toBe(false);
    }
  );

  it.each([null, undefined, {}, { metrics: null }, { metrics: 'bad' }])(
    'returns false instead of throwing for malformed input %j',
    (input) => {
      expect(validate(input as never)).toBe(false);
    }
  );

  it('rejects arrays masquerading as heartbeat or metrics objects', () => {
    const arrayMetrics = Object.assign([], healthy().metrics);
    expect(validate(Object.assign([], healthy(), { metrics: arrayMetrics }) as never)).toBe(false);
    expect(validate({ ...healthy(), metrics: arrayMetrics } as never)).toBe(false);
  });
});
