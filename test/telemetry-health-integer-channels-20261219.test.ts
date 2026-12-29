import { describe, expect, it } from 'vitest';
import * as module20261219 from '../src/modules/active_telemetry_20261219_102256.js';

const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-19T10:22:58.186736+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

describe('telemetry integer activeChannels (20261219_102256)', () => {
  it('accepts the generated heartbeat and integer boundaries', () => {
    expect(module20261219.validateSessionHealth(module20261219.recordActiveSession())).toBe(true);
    expect(module20261219.validateSessionHealth(heartbeat(90, 1))).toBe(true);
  });

  it.each([0, -1, 0.5, 1.5, 99.9, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects non-positive, fractional, or non-finite activeChannels %s',
    (activeChannels) => {
      expect(module20261219.validateSessionHealth(heartbeat(99.8, activeChannels))).toBe(false);
    }
  );

  it.each(['4', true, null, undefined, 4n])(
    'rejects non-number activeChannels %s',
    (activeChannels) => {
      expect(module20261219.validateSessionHealth(heartbeat(99.8, activeChannels))).toBe(false);
    }
  );
});
