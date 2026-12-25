import { describe, expect, it } from 'vitest';
import {
  recordActiveSession as record20261216,
  validateSessionHealth as validate20261216,
} from '../src/modules/active_telemetry_20261216_144523.js';
import {
  recordActiveSession as record20261217,
  validateSessionHealth as validate20261217,
} from '../src/modules/active_telemetry_20261217_145324.js';

const validators = [
  ['20261216-144523', record20261216, validate20261216],
  ['20261217-145324', record20261217, validate20261217],
] as const;

const heartbeat = (latencyMs: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-17T14:53:26.081895+08:00',
  metrics: { healthScore: 99.8, latencyMs, activeChannels: 4 },
});

describe('20261216/20261217 telemetry latency validation', () => {
  it.each(validators)('%s accepts the recorded heartbeat and zero latency boundary', (_id, record, validate) => {
    expect(validate(record() as never)).toBe(true);
    expect(validate(heartbeat(0) as never)).toBe(true);
    expect(validate(heartbeat(42) as never)).toBe(true);
  });

  it.each(validators)('%s rejects invalid latency values', (_id, _record, validate) => {
    for (const latencyMs of [
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '50',
      true,
      null,
      {},
    ]) {
      expect(validate(heartbeat(latencyMs) as never)).toBe(false);
    }
  });

  it.each(validators)('%s rejects metrics that omit latencyMs', (_id, _record, validate) => {
    expect(validate({
      sessionId: 'sess-test',
      account: 'Anyi-zheng',
      timestamp: '2026-12-17T14:53:26.081895+08:00',
      metrics: { healthScore: 99.8, activeChannels: 4 },
    } as never)).toBe(false);
  });
});
