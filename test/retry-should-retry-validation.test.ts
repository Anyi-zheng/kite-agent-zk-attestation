import { describe, expect, it } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

describe('executeWithJitterRetry shouldRetry validation', () => {
  it.each([null, false, 0, 'true', {}, []])(
    'rejects non-function shouldRetry %j before invoking the operation',
    async (shouldRetry) => {
      let calls = 0;
      const operation = async () => {
        calls++;
        return 'ok';
      };

      await expect(executeWithJitterRetry(operation, {
        maxRetries: 3,
        baseDelayMs: 10,
        maxDelayMs: 100,
        shouldRetry: shouldRetry as never,
      })).rejects.toThrow('shouldRetry must be a function');
      expect(calls).toBe(0);
    }
  );

  it('accepts an explicitly undefined shouldRetry and runs the operation once', async () => {
    let calls = 0;
    const result = await executeWithJitterRetry(async () => {
      calls++;
      return 'done';
    }, { maxRetries: 0, shouldRetry: undefined });

    expect(result).toBe('done');
    expect(calls).toBe(1);
  });
});
