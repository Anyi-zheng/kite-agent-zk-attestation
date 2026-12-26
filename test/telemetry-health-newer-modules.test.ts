import { describe, expect, it } from 'vitest';
import { validateSessionHealth as validate20261216 } from '../src/modules/active_telemetry_20261216_144523.js';
import { validateSessionHealth as validate20261217 } from '../src/modules/active_telemetry_20261217_145324.js';

const validators = [
  ['20261216-144523', validate20261216],
  ['20261217-145324', validate20261217],
] as const;

const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-17T14:53:26.081895+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

describe('validateSessionHealth in newer telemetry modules', () => {
  it.each(validators)('%s accepts the recorded heartbeat and the 90-point boundary', (_id, validate) => {
    expect(validate(heartbeat(99.8, 4))).toBe(true);
    expect(validate(heartbeat(90, 1))).toBe(true);
  });

  it.each(validators)('%s rejects scores below 90 and non-positive channels', (_id, validate) => {
    expect(validate(heartbeat(89.999, 1))).toBe(false);
    expect(validate(heartbeat(90, 0))).toBe(false);
    expect(validate(heartbeat(90, -1))).toBe(false);
  });

  it.each(validators)('%s rejects fractional channel counts', (_id, validate) => {
    expect(validate(heartbeat(99.8, 1.5))).toBe(false);
    expect(validate(heartbeat(99.8, 0.5))).toBe(false);
  });

  it.each(validators)('%s returns false for malformed inputs instead of throwing', (_id, validate) => {
    for (const input of [null, undefined, {}, [], { metrics: null }, { metrics: [] }, heartbeat('95', 4), heartbeat(95, '4')]) {
      expect(validate(input as never)).toBe(false);
    }
  });

  it.each(validators)('%s rejects non-finite numeric metrics', (_id, validate) => {
    expect(validate(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validate(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validate(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
  });
});
