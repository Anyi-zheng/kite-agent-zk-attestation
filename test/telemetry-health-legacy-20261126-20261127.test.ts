import { describe, expect, it } from 'vitest';
import record20261126, {
  validateSessionHealth as validate20261126,
  type ActiveSessionHeartbeat as Heartbeat20261126,
} from '../src/modules/active_telemetry_20261126_110421.js';
import record20261127, {
  validateSessionHealth as validate20261127,
  type ActiveSessionHeartbeat as Heartbeat20261127,
} from '../src/modules/active_telemetry_20261127_105823.js';

type Heartbeat = Heartbeat20261126 | Heartbeat20261127;

const healthy = (): Heartbeat => ({
  sessionId: 'sess-test',
  account: 'test-account',
  timestamp: '2026-11-26T11:04:23+08:00',
  metrics: { healthScore: 99.8, latencyMs: 50, activeChannels: 4 },
});

const modules = [
  ['20261126', record20261126, validate20261126, 'sess-20261126-110421'],
  ['20261127', record20261127, validate20261127, 'sess-20261127-105823'],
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

  it('rejects arrays posing as a heartbeat or metrics object', () => {
    const metricsArray = Object.assign([], { healthScore: 99.8, latencyMs: 50, activeChannels: 4 });
    expect(validate({ ...healthy(), metrics: metricsArray } as never)).toBe(false);

    const heartbeatArray = Object.assign([], { ...healthy() });
    expect(validate(heartbeatArray as never)).toBe(false);
  });
});
