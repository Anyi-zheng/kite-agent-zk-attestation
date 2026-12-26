import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth as validate20261130,
  type ActiveSessionHeartbeat,
} from '../src/modules/active_telemetry_20261130_170410.js';
import {
  recordActiveSession as record20261201,
  validateSessionHealth as validate20261201,
} from '../src/modules/active_telemetry_20261201_110417.js';

const validators: ReadonlyArray<readonly [string, (hb: ActiveSessionHeartbeat) => boolean]> = [
  ['20261130-170410', validate20261130],
  ['20261201-110417', validate20261201],
];

const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-01T11:04:19.804141+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

describe('validateSessionHealth in legacy telemetry modules', () => {
  it('accepts each module heartbeat and the inclusive health boundary', () => {
    expect(validate20261130(recordActiveSession())).toBe(true);
    expect(validate20261201(record20261201())).toBe(true);
    for (const [, validate] of validators) {
      expect(validate(heartbeat(90, 1) as unknown as ActiveSessionHeartbeat)).toBe(true);
    }
  });

  it('rejects low health scores and non-positive channel counts', () => {
    for (const [, validate] of validators) {
      expect(validate(heartbeat(89.999, 1) as unknown as ActiveSessionHeartbeat)).toBe(false);
      expect(validate(heartbeat(90, 0) as unknown as ActiveSessionHeartbeat)).toBe(false);
      expect(validate(heartbeat(90, -1) as unknown as ActiveSessionHeartbeat)).toBe(false);
    }
  });

  it('returns false for malformed inputs instead of throwing or coercing values', () => {
    const malformed: unknown[] = [
      null,
      undefined,
      {},
      [],
      { metrics: null },
      { metrics: [] },
      { metrics: { healthScore: '99.8', activeChannels: 4 } },
      { metrics: { healthScore: 99.8, activeChannels: '4' } },
      { metrics: { healthScore: Number.NaN, activeChannels: 4 } },
      { metrics: { healthScore: 99.8, activeChannels: Number.POSITIVE_INFINITY } },
      { metrics: { healthScore: 99.8, activeChannels: 1.5 } },
      { metrics: { healthScore: 99.8, activeChannels: 0.5 } },
    ];
    for (const [, validate] of validators) {
      for (const input of malformed) {
        expect(validate(input as ActiveSessionHeartbeat)).toBe(false);
      }
    }
  });
});
