import { describe, it, expect } from 'vitest';

type Heartbeat = {
  sessionId: string;
  account: string;
  timestamp: string;
  metrics: { healthScore: number; latencyMs: number; activeChannels: number };
};

type TelemetryModule = {
  recordActiveSession: () => Heartbeat;
  validateSessionHealth: (heartbeat: Heartbeat) => boolean;
  default: () => unknown;
};

const modules = import.meta.glob('../src/modules/active_telemetry_*.ts', { eager: true }) as Record<string, TelemetryModule>;
const entries = Object.entries(modules);

describe('generated telemetry modules', () => {
  it('ships at least one heartbeat module', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)('%s reports its own session and a valid heartbeat', (path, module) => {
    const match = path.match(/active_telemetry_(\d{8})_(\d{6})\.ts$/);
    expect(match).not.toBeNull();
    const [, date, time] = match!;

    const heartbeat = module.recordActiveSession();
    expect(heartbeat.sessionId).toBe(`sess-${date}-${time}`);
    expect(heartbeat.account).toBeTruthy();
    expect(heartbeat.timestamp.startsWith(
      `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}`
    )).toBe(true);
    expect(Number.isInteger(heartbeat.metrics.latencyMs)).toBe(true);
    expect(heartbeat.metrics.latencyMs).toBeGreaterThanOrEqual(40);
    expect(heartbeat.metrics.latencyMs).toBeLessThan(100);
    expect(heartbeat.metrics.healthScore).toBe(99.8);
    expect(heartbeat.metrics.activeChannels).toBe(4);
    expect(module.validateSessionHealth).toBeTypeOf('function');
    expect(module.validateSessionHealth(heartbeat)).toBe(true);
    expect(module.default).toBe(module.recordActiveSession);
  });
});
