import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry synchronous operations', () => {
  it('resolves a synchronous return value without scheduling a retry timer', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const operation = vi.fn(() => 'sync result');
      await expect(executeWithJitterRetry(operation, {
        maxRetries: 3, baseDelayMs: 10, maxDelayMs: 10,
      })).resolves.toBe('sync result');
      expect(operation).toHaveBeenCalledTimes(1);
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('retries an operation that throws synchronously before returning a promise', async () => {
    let attempts = 0;
    const operation = (): Promise<string> => {
      attempts++;
      if (attempts < 3) throw new Error('synchronous transient failure');
      return Promise.resolve('ok');
    };

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0,
    })).resolves.toBe('ok');
    expect(attempts).toBe(3);
  });

  it('preserves the exact synchronous error after the retry budget is exhausted', async () => {
    const failure = new Error('synchronous failure');
    let attempts = 0;
    const operation = (): Promise<never> => {
      attempts++;
      throw failure;
    };

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0,
    })).rejects.toBe(failure);
    expect(attempts).toBe(3);
  });
});
