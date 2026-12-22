import { describe, expect, it } from 'vitest';
import * as module20261120 from '../src/modules/active_telemetry_20261120_145247.js';
import * as module20261121 from '../src/modules/active_telemetry_20261121_145223.js';

const modules = [
  ['20261120_145247', module20261120],
  ['20261121_145223', module20261121],
] as const;

describe.each(modules)('legacy telemetry health validation (%s)', (_name, mod) => {
  const heartbeat = (metrics: unknown) => ({ metrics });

  it('accepts the generated heartbeat', () => {
    expect(mod.validateSessionHealth(mod.recordActiveSession())).toBe(true);
  });

  it('accepts the inclusive healthScore=90 and activeChannels=1 boundary', () => {
    expect(mod.validateSessionHealth(heartbeat({ healthScore: 90, activeChannels: 1 }))).toBe(true);
  });

  it.each([
    { healthScore: 89.999, activeChannels: 1 },
    { healthScore: 90, activeChannels: 0 },
    { healthScore: 90, activeChannels: -1 },
    { healthScore: Number.NaN, activeChannels: 1 },
    { healthScore: Number.POSITIVE_INFINITY, activeChannels: 1 },
    { healthScore: 90, activeChannels: Number.NaN },
    { healthScore: 90, activeChannels: Number.POSITIVE_INFINITY },
    { healthScore: 90, activeChannels: 1.5 },
    { healthScore: 90, activeChannels: 0.5 },
    { healthScore: 90, activeChannels: 2.0000001 },
    { healthScore: '99', activeChannels: 4 },
    { healthScore: 99, activeChannels: '4' },
    { healthScore: 99, activeChannels: true },
  ])('rejects invalid or coerced metrics %o', (metrics) => {
    expect(mod.validateSessionHealth(heartbeat(metrics))).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    'heartbeat',
    {},
    { metrics: null },
    { metrics: [] },
    { metrics: 'healthy' },
  ])('returns false for malformed heartbeat %o', (input) => {
    expect(() => mod.validateSessionHealth(input)).not.toThrow();
    expect(mod.validateSessionHealth(input)).toBe(false);
  });
});
