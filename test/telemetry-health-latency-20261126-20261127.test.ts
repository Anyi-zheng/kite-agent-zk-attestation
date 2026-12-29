import { describe, expect, it } from 'vitest';
import record20261126, {
  validateSessionHealth as validate20261126,
} from '../src/modules/active_telemetry_20261126_110421.js';
import record20261127, {
  validateSessionHealth as validate20261127,
} from '../src/modules/active_telemetry_20261127_105823.js';

const heartbeat = (latencyMs: unknown) => ({
  sessionId: 'sess-test',
  account: 'test-account',
  timestamp: '2026-11-26T11:04:23+08:00',
  metrics: { healthScore: 99.8, latencyMs, activeChannels: 4 },
});

const validators = [
  ['20261126', record20261126, validate20261126],
  ['20261127', record20261127, validate20261127],
] as const;

describe.each(validators)(
  'validateSessionHealth latency validation in the %s module',
  (_label, record, validate) => {
    it('accepts the generated heartbeat and the zero latency boundary', () => {
      expect(validate(record())).toBe(true);
      expect(validate(heartbeat(0) as never)).toBe(true);
      expect(validate(heartbeat(42) as never)).toBe(true);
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
    ])('rejects invalid latency: %s', (_case, latencyMs) => {
      expect(validate(heartbeat(latencyMs) as never)).toBe(false);
    });
  }
);
