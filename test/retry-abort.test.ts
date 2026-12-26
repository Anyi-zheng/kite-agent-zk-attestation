import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry abort signal', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('rejects before invoking the operation when already aborted', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled before start');
    controller.abort(reason);
    const operation = vi.fn(async () => 'ok');

    await expect(executeWithJitterRetry(operation, { signal: controller.signal }))
      .rejects.toBe(reason);
    expect(operation).not.toHaveBeenCalled();
  });

  it('validates signal before running the operation', async () => {
    const operation = vi.fn(async () => 'ok');
    for (const signal of [null, {}, 'signal', 42]) {
      await expect(executeWithJitterRetry(operation, { signal: signal as never }))
        .rejects.toThrow('signal must be an AbortSignal');
    }
    expect(operation).not.toHaveBeenCalled();
  });

  it('rejects with the abort reason when aborted during an operation failure', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled during operation');
    const operation = vi.fn(async () => {
      controller.abort(reason);
      throw new Error('temporary failure');
    });

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      signal: controller.signal,
    })).rejects.toBe(reason);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending retry delay, clears its timer, and does not retry', async () => {
    let scheduled: (() => void) | undefined;
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      scheduled = fn;
      return 17 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout').mockImplementation(() => {});
    const controller = new AbortController();
    const reason = new Error('cancelled during backoff');
    const operation = vi.fn().mockRejectedValue(new Error('temporary failure'));

    const pending = executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 1000,
      maxDelayMs: 1000,
      signal: controller.signal,
    });
    await new Promise(resolve => setImmediate(resolve));
    expect(scheduled).toBeTypeOf('function');
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(1);

    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(17);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
  });

  it('still retries and resolves normally while the signal remains active', async () => {
    const controller = new AbortController();
    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      attempts++;
      if (attempts < 3) throw new Error('temporary failure');
      return 'ok';
    }, {
      maxRetries: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      signal: controller.signal,
    });

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });
});
