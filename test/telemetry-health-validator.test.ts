import { describe, it, expect } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
  type ActiveSessionHeartbeat,
} from '../src/modules/active_telemetry_20261215_143950.js';

function expectRejectedWithoutThrowing(heartbeat: unknown): void {
  expect(() => validateSessionHealth(heartbeat as never)).not.toThrow();
  expect(validateSessionHealth(heartbeat as never)).toBe(false);
}

describe('validateSessionHealth', () => {
  it('accepts the generated healthy heartbeat', () => {
    expect(validateSessionHealth(recordActiveSession())).toBe(true);
  });

  it.each([
    ['low health score', { metrics: { healthScore: 89.9, latencyMs: 50, activeChannels: 4 } }],
    ['no active channels', { metrics: { healthScore: 99.8, latencyMs: 50, activeChannels: 0 } }],
    ['non-integer channel count', { metrics: { healthScore: 99.8, latencyMs: 50, activeChannels: 4.5 } }],
    ['NaN health score', { metrics: { healthScore: Number.NaN, latencyMs: 50, activeChannels: 4 } }],
    ['negative latency', { metrics: { healthScore: 99.8, latencyMs: -1, activeChannels: 4 } }],
    ['NaN latency', { metrics: { healthScore: 99.8, latencyMs: Number.NaN, activeChannels: 4 } }],
    ['infinite latency', { metrics: { healthScore: 99.8, latencyMs: Number.POSITIVE_INFINITY, activeChannels: 4 } }],
  ])('rejects %s', (_label, heartbeat) => {
    expect(validateSessionHealth(heartbeat as ActiveSessionHeartbeat)).toBe(false);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty object', {}],
    ['missing metrics', { metrics: null }],
    ['string metrics', { metrics: { healthScore: '99.8', latencyMs: 50, activeChannels: '4' } }],
  ])('returns false without throwing for %s', (_label, heartbeat) => {
    expectRejectedWithoutThrowing(heartbeat);
  });
});
