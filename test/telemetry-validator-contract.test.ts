import { describe, expect, it } from 'vitest';

type Heartbeat = {
  sessionId: string;
  account: string;
  timestamp: string;
  metrics: { healthScore: number; latencyMs: number; activeChannels: number };
};

type TelemetryModule = {
  recordActiveSession: () => Heartbeat;
  validateSessionHealth: (heartbeat: Heartbeat) => boolean;
};

const modules = import.meta.glob('../src/modules/active_telemetry_*.ts', { eager: true }) as Record<string, TelemetryModule>;
const entries = Object.entries(modules);

const boundaryHeartbeat: Heartbeat = {
  sessionId: 'sess-test',
  account: 'tester',
  timestamp: '2026-01-01T00:00:00+08:00',
  metrics: { healthScore: 90, latencyMs: 50, activeChannels: 1 },
};

const malformedInputs: unknown[] = [
  null,
  undefined,
  42,
  'heartbeat',
  [],
  {},
  { metrics: null },
  { metrics: [] },
  { metrics: 'healthy' },
  { metrics: { healthScore: 89.999, latencyMs: 50, activeChannels: 4 } },
  { metrics: { healthScore: 90, latencyMs: 50, activeChannels: 0 } },
  { metrics: { healthScore: 90, latencyMs: 50, activeChannels: -1 } },
  { metrics: { healthScore: Number.NaN, latencyMs: 50, activeChannels: 4 } },
  { metrics: { healthScore: Number.POSITIVE_INFINITY, latencyMs: 50, activeChannels: 4 } },
  { metrics: { healthScore: '90', latencyMs: 50, activeChannels: 4 } },
  { metrics: { healthScore: 90, latencyMs: 50, activeChannels: '4' } },
  { metrics: { healthScore: 90, latencyMs: 50, activeChannels: Number.POSITIVE_INFINITY } },
  { metrics: { healthScore: 90, latencyMs: 50, activeChannels: true } },
];

function callValidator(module: TelemetryModule, value: unknown): boolean {
  let result: unknown;
  expect(() => {
    result = module.validateSessionHealth(value as Heartbeat);
  }).not.toThrow();
  expect(typeof result).toBe('boolean');
  return result as boolean;
}

describe('generated telemetry validator contract', () => {
  it('discovers every generated telemetry module', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)('%s accepts healthy boundaries and rejects malformed input without throwing', (_path, module) => {
    expect(callValidator(module, module.recordActiveSession())).toBe(true);
    expect(callValidator(module, boundaryHeartbeat)).toBe(true);
    for (const input of malformedInputs) {
      expect(callValidator(module, input), `expected malformed input ${JSON.stringify(input)} to be rejected`).toBe(false);
    }
  });
});
