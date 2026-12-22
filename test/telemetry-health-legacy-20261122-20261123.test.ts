import { describe, expect, it } from 'vitest';
import {
  recordActiveSession as record1122,
  validateSessionHealth as validate1122,
  type ActiveSessionHeartbeat as Heartbeat1122,
} from '../src/modules/active_telemetry_20261122_171841.js';
import {
  recordActiveSession as record1123,
  validateSessionHealth as validate1123,
  type ActiveSessionHeartbeat as Heartbeat1123,
} from '../src/modules/active_telemetry_20261123_105030.js';

const heartbeat = <T extends Heartbeat1122 | Heartbeat1123>(
  healthScore: unknown,
  activeChannels: unknown
): T => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-11-22T17:18:41+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
} as unknown as T);

describe('legacy telemetry session health (20261122/20261123)', () => {
  it('accepts each module heartbeat and the inclusive health boundary', () => {
    expect(validate1122(record1122())).toBe(true);
    expect(validate1123(record1123())).toBe(true);
    expect(record1122().sessionId).toBe('sess-20261122-171841');
    expect(record1123().sessionId).toBe('sess-20261123-105030');
    expect(validate1122(heartbeat(90, 1))).toBe(true);
    expect(validate1123(heartbeat(90, 1))).toBe(true);
  });

  it.each([
    ['20261122', validate1122],
    ['20261123', validate1123],
  ] as const)('rejects invalid health values in %s', (_label, validate) => {
    expect(validate(heartbeat(89.999, 1))).toBe(false);
    expect(validate(heartbeat(90, 0))).toBe(false);
    expect(validate(heartbeat(90, -1))).toBe(false);
    expect(validate(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validate(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validate(heartbeat(95, Number.NaN))).toBe(false);
    expect(validate(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
    expect(validate(heartbeat(95, 1.5))).toBe(false);
  });

  it.each([
    ['20261122', validate1122],
    ['20261123', validate1123],
  ] as const)('returns false for malformed or coercible input in %s', (_label, validate) => {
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
      expect(validate(input as never)).toBe(false);
    }
  });
});
