import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('executeWithJitterRetry abort precedence while shouldRetry runs', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['returns false', () => false],
    ['throws', () => { throw new Error('predicate failure'); }],
  ])('rejects with the abort reason when the predicate %s after abort', async (_label, decide) => {
    const controller = new AbortController();
    const reason = new Error('cancelled during predicate');
    const gate = deferred();
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const operation = vi.fn(async () => {
      throw new Error('transient operation failure');
    });

    const pending = executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 1000,
      maxDelayMs: 1000,
      signal: controller.signal,
      shouldRetry: async () => {
        await gate.promise;
        return decide();
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(operation).toHaveBeenCalledTimes(1);

    controller.abort(reason);
    gate.resolve();

    await expect(pending).rejects.toBe(reason);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy).not.toHaveBeenCalled();
  });

  it('still rethrows the operation error when the predicate throws without an abort', async () => {
    const operationError = new Error('operation failed');
    await expect(executeWithJitterRetry(async () => {
      throw operationError;
    }, {
      maxRetries: 1,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: () => { throw new Error('predicate bug'); },
    })).rejects.toBe(operationError);
  });
});
