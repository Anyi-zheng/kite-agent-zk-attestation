import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry abort during shouldRetry', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stops without scheduling a retry when abort happens during an async predicate', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled during predicate');
    let release!: () => void;
    const predicateGate = new Promise<void>(resolve => { release = resolve; });
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const operation = vi.fn(async () => {
      throw new Error('transient failure');
    });

    const pending = executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 1000,
      maxDelayMs: 1000,
      signal: controller.signal,
      shouldRetry: async () => {
        await predicateGate;
        return true;
      },
    });
    await new Promise(resolve => setImmediate(resolve));
    expect(operation).toHaveBeenCalledTimes(1);

    controller.abort(reason);
    release();
    await expect(pending).rejects.toBe(reason);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy).not.toHaveBeenCalled();
  });
});
