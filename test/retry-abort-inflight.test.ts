import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry abort during an in-flight attempt', () => {
  it('returns the resolved result of an operation that finishes after the signal aborts', async () => {
    const controller = new AbortController();
    const operation = vi.fn(async () => {
      controller.abort(new Error('cancelled while running'));
      return 'completed';
    });

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      signal: controller.signal,
    })).resolves.toBe('completed');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('returns the result of a retry attempt that aborts while already running', async () => {
    const controller = new AbortController();
    let attempts = 0;
    const operation = vi.fn(async () => {
      attempts++;
      if (attempts === 1) throw new Error('transient failure');
      controller.abort(new Error('cancelled on retry'));
      return 'recovered';
    });

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      signal: controller.signal,
    })).resolves.toBe('recovered');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('does not schedule another attempt after an aborted in-flight failure', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const controller = new AbortController();
      const reason = new Error('cancelled while failing');
      const shouldRetry = vi.fn(() => true);
      const operation = vi.fn(async () => {
        controller.abort(reason);
        throw new Error('temporary failure');
      });

      await expect(executeWithJitterRetry(operation, {
        maxRetries: 3,
        baseDelayMs: 1000,
        maxDelayMs: 1000,
        shouldRetry,
        signal: controller.signal,
      })).rejects.toBe(reason);
      expect(operation).toHaveBeenCalledTimes(1);
      expect(shouldRetry).not.toHaveBeenCalled();
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });
});
