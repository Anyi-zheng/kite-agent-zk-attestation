import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

describe('executeWithJitterRetry options snapshot', () => {
  it('keeps the retry policy when the caller mutates options during an attempt', async () => {
    const delays: number[] = [];
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      delays.push(ms as number);
      fn();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    try {
      const options = {
        maxRetries: 2,
        baseDelayMs: 0,
        maxDelayMs: 0,
        shouldRetry: () => true,
      };
      let attempts = 0;
      const result = await executeWithJitterRetry(async () => {
        attempts++;
        if (attempts === 1) {
          options.maxRetries = 0;
          options.baseDelayMs = 10_000;
          options.maxDelayMs = 10_000;
          options.shouldRetry = () => false;
          throw new Error('transient');
        }
        if (attempts < 3) throw new Error('transient');
        return 'ok';
      }, options);

      expect(result).toBe('ok');
      expect(attempts).toBe(3);
      expect(delays).toEqual([0, 0]);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('reads each options getter once before invoking the operation', async () => {
    const reads = { maxRetries: 0, baseDelayMs: 0, maxDelayMs: 0, shouldRetry: 0 };
    const options = {
      get maxRetries() {
        reads.maxRetries++;
        return reads.maxRetries === 1 ? 2 : 0;
      },
      get baseDelayMs() {
        reads.baseDelayMs++;
        return 0;
      },
      get maxDelayMs() {
        reads.maxDelayMs++;
        return 0;
      },
      get shouldRetry() {
        reads.shouldRetry++;
        return () => reads.shouldRetry === 1;
      },
    };
    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      attempts++;
      if (attempts < 3) throw new Error('transient');
      return 'ok';
    }, options);

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(reads).toEqual({ maxRetries: 1, baseDelayMs: 1, maxDelayMs: 1, shouldRetry: 1 });
  });

  it('runs once with no scheduled delays when options are omitted', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      let attempts = 0;
      const result = await executeWithJitterRetry(async () => {
        attempts++;
        return 'ok';
      });

      expect(result).toBe('ok');
      expect(attempts).toBe(1);
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });
});
