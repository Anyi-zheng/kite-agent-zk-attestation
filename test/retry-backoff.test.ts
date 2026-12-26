import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry', () => {
  it('retries a failed operation until it succeeds', async () => {
    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      attempts++;
      if (attempts < 3) throw new Error('temporary failure');
      return 'ok';
    }, { maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0 });
    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });
  it('preserves the final error and stops after configured retries', async () => {
    const failure = new Error('unavailable');
    let attempts = 0;
    await expect(executeWithJitterRetry(async () => {
      attempts++;
      throw failure;
    }, { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 })).rejects.toBe(failure);
    expect(attempts).toBe(3);
  });
  it('stops when shouldRetry returns false', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('invalid proof'));
    const shouldRetry = vi.fn().mockReturnValue(false);
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0, shouldRetry,
    })).rejects.toThrow('invalid proof');
    expect(operation).toHaveBeenCalledTimes(1);
    expect(shouldRetry).toHaveBeenCalledWith(expect.any(Error), 1);
  });
  it('honors a false result from an async shouldRetry predicate', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('invalid proof'));
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0, shouldRetry: async () => false,
    })).rejects.toThrow('invalid proof');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('awaits an async shouldRetry predicate before retrying', async () => {
    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      if (++attempts < 3) throw new Error('temporary failure');
      return 'ok';
    }, {
      maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0,
      shouldRetry: async (_err, attempt) => attempt < 3,
    });
    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });

  it('only retries when shouldRetry returns literal true', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('original failure'));
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0, shouldRetry: () => 1 as never,
    })).rejects.toThrow('original failure');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('awaits a predicate resolving to a truthy non-boolean and stops retrying', async () => {
    const failure = new Error('original failure');
    const operation = vi.fn().mockRejectedValue(failure);
    const shouldRetry = vi.fn(async () => 'true' as never);

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0, shouldRetry,
    })).rejects.toBe(failure);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(shouldRetry).toHaveBeenCalledTimes(1);
  });

  it('rethrows the operation error when an async shouldRetry predicate rejects', async () => {
    const failure = new Error('operation failed');
    const operation = vi.fn().mockRejectedValue(failure);
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0,
      shouldRetry: async () => { throw new Error('predicate bug'); },
    })).rejects.toBe(failure);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ maxRetries: Number.NaN }, 'maxRetries'],
    [{ maxRetries: Number.POSITIVE_INFINITY }, 'maxRetries'],
    [{ maxRetries: Number.MAX_SAFE_INTEGER + 1 }, 'maxRetries'],
    [{ maxRetries: -1 }, 'maxRetries'],
    [{ maxRetries: 1.5 }, 'maxRetries'],
    [{ baseDelayMs: Number.NaN }, 'baseDelayMs'],
    [{ baseDelayMs: Number.POSITIVE_INFINITY }, 'baseDelayMs'],
    [{ baseDelayMs: -1 }, 'baseDelayMs'],
    [{ maxDelayMs: Number.NaN }, 'maxDelayMs'],
    [{ maxDelayMs: Number.POSITIVE_INFINITY }, 'maxDelayMs'],
    [{ maxDelayMs: -1 }, 'maxDelayMs'],
  ])('rejects invalid options before invoking operation: %o', async (options, field) => {
    const operation = vi.fn().mockResolvedValue('ok');
    await expect(executeWithJitterRetry(operation, options)).rejects.toThrow(field);
    expect(operation).not.toHaveBeenCalled();
  });
  it('rejects a non-function operation immediately instead of retrying it', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      await expect(
        executeWithJitterRetry(undefined as never, { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 10 })
      ).rejects.toThrow('operation must be a function');
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('never schedules a NaN delay when the exponent overflows', async () => {
    const delays: unknown[] = [];
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      delays.push(ms);
      fn();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    try {
      await expect(
        executeWithJitterRetry(async () => { throw new Error('down'); }, {
          maxRetries: 1100, baseDelayMs: 0, maxDelayMs: 10,
        })
      ).rejects.toThrow('down');
      expect(delays).toHaveLength(1100);
      expect(delays.every((d) => Number.isFinite(d as number))).toBe(true);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('rethrows the operation error when shouldRetry itself throws', async () => {
    const failure = new Error('operation failed');
    const operation = vi.fn().mockRejectedValue(failure);
    const shouldRetry = vi.fn(() => { throw new Error('predicate bug'); });
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0, shouldRetry,
    })).rejects.toBe(failure);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('returns a first-attempt success without consulting shouldRetry or scheduling a delay', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const shouldRetry = vi.fn(() => true);
      await expect(executeWithJitterRetry(async () => 'done', Object.freeze({
        maxRetries: 2, baseDelayMs: 10, maxDelayMs: 100, shouldRetry,
      }))).resolves.toBe('done');
      expect(shouldRetry).not.toHaveBeenCalled();
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('does not schedule a delay when shouldRetry rejects a retry', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const failure = new Error('fatal');
      const operation = vi.fn().mockRejectedValue(failure);
      const shouldRetry = vi.fn().mockReturnValue(false);
      await expect(executeWithJitterRetry(operation, Object.freeze({
        maxRetries: 3, baseDelayMs: 10, maxDelayMs: 100, shouldRetry,
      }))).rejects.toBe(failure);
      expect(operation).toHaveBeenCalledTimes(1);
      expect(shouldRetry).toHaveBeenCalledTimes(1);
      expect(setTimeoutSpy).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it.each(['yes', true, 1, {}])('rejects a non-function shouldRetry (%s) before running the operation', async (shouldRetry) => {
    const operation = vi.fn().mockRejectedValue(new Error('original failure'));
    await expect(executeWithJitterRetry(operation, {
      baseDelayMs: 0, maxDelayMs: 0, shouldRetry: shouldRetry as never,
    })).rejects.toThrow(TypeError);
    expect(operation).not.toHaveBeenCalled();
  });
});
