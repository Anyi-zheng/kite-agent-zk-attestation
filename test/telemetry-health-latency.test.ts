import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261215_143950.js';

const heartbeat = (latencyMs: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-15T14:39:52.704862+08:00',
  metrics: { healthScore: 99.8, latencyMs, activeChannels: 4 },
});

describe('20261215 telemetry latency validation', () => {
  it('accepts the recorded heartbeat and a zero latency boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(validateSessionHealth(heartbeat(0) as never)).toBe(true);
  });

  it.each([
    ['negative', -1],
    ['NaN', Number.NaN],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['string', '50'],
    ['missing', undefined],
    ['null', null],
  ])('rejects invalid latency: %s', (_label, latencyMs) => {
    expect(validateSessionHealth(heartbeat(latencyMs) as never)).toBe(false);
  });
});
