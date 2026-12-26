import { describe, expect, it } from 'vitest';
import * as legacy1119 from '../src/modules/active_telemetry_20261119_144701.js';
import * as legacy1120 from '../src/modules/active_telemetry_20261120_102852.js';

const modules = [
  ['20261119-144701', legacy1119],
  ['20261120-102852', legacy1120],
] as const;

describe.each(modules)('legacy telemetry %s session health', (_label, telemetry) => {
  it('accepts the recorded heartbeat', () => {
    expect(telemetry.validateSessionHealth(telemetry.recordActiveSession())).toBe(true);
  });

  it('accepts the inclusive acceptance boundary', () => {
    expect(telemetry.validateSessionHealth({
      metrics: { healthScore: 90, activeChannels: 1 },
    })).toBe(true);
  });

  it.each([
    ['low score', { metrics: { healthScore: 89.999, activeChannels: 4 } }],
    ['zero channels', { metrics: { healthScore: 95, activeChannels: 0 } }],
    ['negative channels', { metrics: { healthScore: 95, activeChannels: -1 } }],
    ['non-finite score', { metrics: { healthScore: Number.NaN, activeChannels: 4 } }],
    ['infinite score', { metrics: { healthScore: Number.POSITIVE_INFINITY, activeChannels: 4 } }],
    ['string score', { metrics: { healthScore: '99', activeChannels: 4 } }],
    ['string channels', { metrics: { healthScore: 99, activeChannels: '4' } }],
    ['boolean channels', { metrics: { healthScore: 99, activeChannels: true } }],
    ['fractional channels', { metrics: { healthScore: 95, activeChannels: 4.5 } }],
    ['non-finite channels', { metrics: { healthScore: 95, activeChannels: Number.NaN } }],
    ['infinite channels', { metrics: { healthScore: 95, activeChannels: Number.POSITIVE_INFINITY } }],
  ])('rejects invalid metrics: %s', (_case, heartbeat) => {
    expect(telemetry.validateSessionHealth(heartbeat)).toBe(false);
  });

  it.each([null, undefined, 42, 'heartbeat', [], { metrics: null }, { metrics: [] }, {}])(
    'returns false for malformed input %j',
    (heartbeat) => {
      expect(telemetry.validateSessionHealth(heartbeat)).toBe(false);
    }
  );
});
