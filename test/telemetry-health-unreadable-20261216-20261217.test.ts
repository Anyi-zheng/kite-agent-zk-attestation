import { describe, expect, it } from 'vitest';
import { validateSessionHealth as validate20261216 } from '../src/modules/active_telemetry_20261216_144523.js';
import { validateSessionHealth as validate20261217 } from '../src/modules/active_telemetry_20261217_145324.js';

const validators = [
  ['20261216-144523', validate20261216],
  ['20261217-145324', validate20261217],
] as const;

const healthy = {
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-17T14:53:26.081895+08:00',
  metrics: { healthScore: 99.8, latencyMs: 42, activeChannels: 4 },
};

describe('telemetry validators reject unreadable heartbeats without throwing', () => {
  it.each(validators)('%s returns false for a revoked proxy', (_id, validate) => {
    const { proxy, revoke } = Proxy.revocable(healthy, {});
    revoke();
    expect(() => validate(proxy as never)).not.toThrow();
    expect(validate(proxy as never)).toBe(false);
  });

  it.each(validators)('%s returns false when reading metrics throws', (_id, validate) => {
    const heartbeat = {
      ...healthy,
      get metrics(): never {
        throw new Error('metrics unavailable');
      },
    };
    expect(() => validate(heartbeat as never)).not.toThrow();
    expect(validate(heartbeat as never)).toBe(false);
  });

  it.each(validators)('%s returns false when a metric getter throws', (_id, validate) => {
    const heartbeat = {
      ...healthy,
      metrics: {
        ...healthy.metrics,
        get healthScore(): never {
          throw new Error('health score unavailable');
        },
      },
    };
    expect(() => validate(heartbeat as never)).not.toThrow();
    expect(validate(heartbeat as never)).toBe(false);
  });
});
