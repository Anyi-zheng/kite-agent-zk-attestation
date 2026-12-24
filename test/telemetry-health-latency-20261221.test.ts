import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261221_102724.js';

const heartbeat = (latencyMs: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-21T10:27:25.602236+08:00',
  metrics: { healthScore: 99.8, latencyMs, activeChannels: 4 },
});

describe('validateSessionHealth latency validation in the 20261221 module', () => {
  it('accepts the recorded heartbeat and the zero latency boundary', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
    expect(validateSessionHealth(heartbeat(0))).toBe(true);
    expect(validateSessionHealth(heartbeat(42))).toBe(true);
  });

  it('rejects negative, non-finite, and non-numeric latency', () => {
    for (const latency of [-1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '42', null, undefined]) {
      expect(validateSessionHealth(heartbeat(latency) as never)).toBe(false);
    }
  });
});
