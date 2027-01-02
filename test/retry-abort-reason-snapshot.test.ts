import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

type FakeSignalOptions = {
  aborted: () => boolean;
  reason?: () => unknown;
};

function fakeSignal({ aborted, reason }: FakeSignalOptions) {
  const listeners = new Set<() => void>();
  const signal = {
    get aborted() {
      return aborted();
    },
    addEventListener(type: string, listener: () => void) {
      if (type === 'abort') listeners.add(listener);
    },
    removeEventListener(type: string, listener: () => void) {
      if (type === 'abort') listeners.delete(listener);
    },
    ...(reason ? { get reason() { return reason(); } } : {}),
  };
  return {
    signal: signal as unknown as AbortSignal,
    abort: () => {
      for (const listener of [...listeners]) listener();
    },
  };
}

describe('executeWithJitterRetry abort reason handling', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads an aborted signal reason once and preserves the first value', async () => {
    const reason = new Error('cancelled before start');
    let reads = 0;
    const { signal } = fakeSignal({
      aborted: () => true,
      reason: () => {
        reads++;
        return reads === 1 ? reason : undefined;
      },
    });
    const operation = vi.fn(async () => 'ok');

    await expect(executeWithJitterRetry(operation, { signal })).rejects.toBe(reason);
    expect(reads).toBe(1);
    expect(operation).not.toHaveBeenCalled();
  });

  it('reads the abort reason once when cancelling a pending retry delay', async () => {
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((() => 17) as unknown as typeof setTimeout);
    vi.spyOn(globalThis, 'clearTimeout').mockImplementation(() => {});
    const reason = new Error('cancelled during backoff');
    let aborted = false;
    let reads = 0;
    const { signal, abort } = fakeSignal({
      aborted: () => aborted,
      reason: () => {
        reads++;
        return reads === 1 ? reason : undefined;
      },
    });
    const operation = vi.fn().mockRejectedValue(new Error('temporary failure'));

    const pending = executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 1000,
      maxDelayMs: 1000,
      signal,
    });
    await new Promise(resolve => setImmediate(resolve));
    expect(operation).toHaveBeenCalledTimes(1);

    aborted = true;
    abort();
    await expect(pending).rejects.toBe(reason);
    expect(reads).toBe(1);
  });

  it('falls back to an AbortError when a duck-typed signal has no reason', async () => {
    const { signal } = fakeSignal({ aborted: () => true });
    let error: unknown;
    try {
      await executeWithJitterRetry(async () => 'ok', { signal });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('AbortError');
    expect((error as Error).message).toBe('The operation was aborted');
  });
});
