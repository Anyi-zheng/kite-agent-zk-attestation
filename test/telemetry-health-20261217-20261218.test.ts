import { describe, expect, it } from 'vitest';
import {
  recordActiveSession as record1217,
  validateSessionHealth as validate1217,
} from '../src/modules/active_telemetry_20261217_145324.js';
import {
  recordActiveSession as record1218,
  validateSessionHealth as validate1218,
} from '../src/modules/active_telemetry_20261218_144421.js';

const modules = [
  ['20261217', record1217, validate1217],
  ['20261218', record1218, validate1218],
] as const;

describe('telemetry session health validation (20261217/20261218)', () => {
  for (const [name, recordActiveSession, validateSessionHealth] of modules) {
    describe(name, () => {
      it('accepts the recorded heartbeat', () => {
        expect(validateSessionHealth(recordActiveSession())).toBe(true);
      });

      it('accepts the inclusive health score and channel boundaries', () => {
        const heartbeat = recordActiveSession();
        expect(validateSessionHealth({ ...heartbeat, metrics: { ...heartbeat.metrics, healthScore: 90, activeChannels: 1 } })).toBe(true);
      });

      it('rejects low scores, non-positive channels, and non-finite metrics', () => {
        const heartbeat = recordActiveSession();
        expect(validateSessionHealth({ ...heartbeat, metrics: { ...heartbeat.metrics, healthScore: 89.999 } })).toBe(false);
        expect(validateSessionHealth({ ...heartbeat, metrics: { ...heartbeat.metrics, activeChannels: 0 } })).toBe(false);
        expect(validateSessionHealth({ ...heartbeat, metrics: { ...heartbeat.metrics, healthScore: Number.NaN } })).toBe(false);
        expect(validateSessionHealth({ ...heartbeat, metrics: { ...heartbeat.metrics, activeChannels: Number.POSITIVE_INFINITY } })).toBe(false);
      });

      it('returns false for malformed input instead of throwing or coercing', () => {
        expect(validateSessionHealth(null as never)).toBe(false);
        expect(validateSessionHealth(undefined as never)).toBe(false);
        expect(validateSessionHealth([] as never)).toBe(false);
        expect(validateSessionHealth({} as never)).toBe(false);
        const heartbeat = recordActiveSession();
        expect(validateSessionHealth({ ...heartbeat, metrics: null } as never)).toBe(false);
        expect(validateSessionHealth({
          ...heartbeat,
          metrics: { ...heartbeat.metrics, healthScore: '99' },
        } as never)).toBe(false);
        expect(validateSessionHealth({
          ...heartbeat,
          metrics: { ...heartbeat.metrics, activeChannels: true },
        } as never)).toBe(false);
      });
    });
  }
});
