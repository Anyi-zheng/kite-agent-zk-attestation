import { describe, expect, it } from 'vitest';
import {
  recordActiveSession,
  validateSessionHealth,
} from '../src/modules/active_telemetry_20261221_102724.js';

/**
 * Builds a minimal heartbeat payload for validating {@link validateSessionHealth}.
 *
 * The values are intentionally typed as `unknown` so tests can exercise
 * malformed and non-finite inputs without TypeScript coercion.
 */
const heartbeat = (healthScore: unknown, activeChannels: unknown) => ({
  sessionId: 'sess-test',
  account: 'Anyi-zheng',
  timestamp: '2026-12-21T10:27:25.602236+08:00',
  metrics: { healthScore, latencyMs: 42, activeChannels },
});

/**
 * Covers the health contract for the 2026-12-21 telemetry module:
 * - `healthScore` must be finite and at least 90 (inclusive).
 * - `activeChannels` must be a finite, positive integer.
 * - Malformed payloads return `false` rather than throwing or coercing values.
 */
describe('validateSessionHealth in the 20261221 telemetry module', () => {
  it('accepts the recorded heartbeat and inclusive healthy boundaries', () => {
    const recorded = recordActiveSession();
    expect(recorded.sessionId).toBe('sess-20261221-102724');
    expect(validateSessionHealth(recorded)).toBe(true);
    expect(validateSessionHealth(heartbeat(99.8, 4))).toBe(true);
    expect(validateSessionHealth(heartbeat(90, 1))).toBe(true);
  });

  it('rejects scores below 90 and non-positive or fractional channel counts', () => {
    expect(validateSessionHealth(heartbeat(89.999, 1))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, 0))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, -1))).toBe(false);
    expect(validateSessionHealth(heartbeat(90, 1.5))).toBe(false);
  });

  it('returns false for malformed inputs instead of throwing or coercing values', () => {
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
      expect(validateSessionHealth(input as never)).toBe(false);
    }
  });

  it('rejects non-finite numeric metrics', () => {
    expect(validateSessionHealth(heartbeat(Number.NaN, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(Number.POSITIVE_INFINITY, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(Number.NEGATIVE_INFINITY, 4))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, Number.NaN))).toBe(false);
    expect(validateSessionHealth(heartbeat(95, Number.POSITIVE_INFINITY))).toBe(false);
  });
});
