import { describe, expect, it } from 'vitest';
import recordActiveSession, {
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261118_201046.js';

const heartbeat = (latencyMs: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-11-18T20:10:48+08:00',
  metrics: { healthScore: 99.8, latencyMs, activeChannels: 4 },
});

describe('validateSessionHealth latency validation in the 20261118 module', () => {
  it('accepts the recorded heartbeat and the zero latency boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(validateSessionHealth(heartbeat(0) as never)).toBe(true);
    expect(validateSessionHealth(heartbeat(42) as never)).toBe(true);
  });

  it.each([
    ['negative', -1],
    ['negative fraction', -0.5],
    ['NaN', Number.NaN],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
    ['string', '42'],
    ['null', null],
    ['missing', undefined],
  ])('rejects invalid latency: %s', (_label, latencyMs) => {
    expect(validateSessionHealth(heartbeat(latencyMs) as never)).toBe(false);
  });
});
