import { describe, it, expect } from 'vitest';
import {
  validateSessionHealth,
  type ActiveSessionHeartbeat,
} from '../src/modules/active_telemetry_20261215_143950.js';

const heartbeat = (healthScore: number, activeChannels: number): ActiveSessionHeartbeat => ({
  sessionId: 'sess-test',
  account: 'tester',
  timestamp: '2026-12-15T14:39:52.704862+08:00',
  metrics: { healthScore, latencyMs: 50, activeChannels },
});

describe('validateSessionHealth boundaries', () => {
  it('accepts the exact minimum health score and one active channel', () => {
    expect(validateSessionHealth(heartbeat(90, 1))).toBe(true);
  });

  it('rejects a health score below 90', () => {
    expect(validateSessionHealth(heartbeat(89.999, 1))).toBe(false);
  });
});
