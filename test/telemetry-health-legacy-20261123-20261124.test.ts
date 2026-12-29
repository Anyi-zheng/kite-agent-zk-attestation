import { describe, expect, it } from 'vitest';
import {
  recordActiveSession as record1123,
  validateSessionHealth as validate1123,
  type ActiveSessionHeartbeat as Heartbeat1123,
} from '../src/modules/active_telemetry_20261123_145906.js';
import {
  recordActiveSession as record1124,
  validateSessionHealth as validate1124,
  type ActiveSessionHeartbeat as Heartbeat1124,
} from '../src/modules/active_telemetry_20261124_105900.js';

const heartbeat = <T extends Heartbeat1123 | Heartbeat1124>(
  healthScore: unknown,
  activeChannels: unknown
): T =>
  ({
    sessionId: 'sess-test',
    account: 'Anyi-zheng',
    timestamp: '2026-11-24T10:59:04.035789+08:00',
    metrics: { healthScore, latencyMs: 42, activeChannels },
  } as unknown as T);

const validators: ReadonlyArray<
  readonly [string, (hb: Heartbeat1123 | Heartbeat1124) => boolean]
> = [
  ['20261123-145906', validate1123],
  ['20261124-105900', validate1124],
];

describe('legacy telemetry session health (20261123-145906/20261124-105900)', () => {
  it('accepts each module heartbeat and the inclusive health boundary', () => {
    expect(record1123().sessionId).toBe('sess-20261123-145906');
    expect(record1124().sessionId).toBe('sess-20261124-105900');
    expect(validate1123(record1123())).toBe(true);
    expect(validate1124(record1124())).toBe(true);
    for (const [, validate] of validators) {
      expect(validate(heartbeat(90, 1))).toBe(true);
    }
  });

  it.each(validators)('rejects low health and non-positive channels in %s', (_label, validate) => {
    expect(validate(heartbeat(89.999, 1))).toBe(false);
    expect(validate(heartbeat(90, 0))).toBe(false);
    expect(validate(heartbeat(90, -1))).toBe(false);
  });

  it.each(validators)('rejects non-integer activeChannels in %s', (_label, validate) => {
    for (const channels of [0.5, 1.5, 4.5]) {
      expect(validate(heartbeat(95, channels))).toBe(false);
    }
    expect(validate(heartbeat(95, 4))).toBe(true);
  });

  it.each(validators)('rejects non-finite numeric values in %s', (_label, validate) => {
    expect(validate(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validate(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validate(heartbeat(95, Number.NaN))).toBe(false);
    expect(validate(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
  });

  it.each(validators)('returns false for malformed or coercible input in %s', (_label, validate) => {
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
