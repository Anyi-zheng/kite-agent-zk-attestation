import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry retry delay abort lifecycle', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rejects with the default AbortError reason while waiting for a retry delay', async () => {
    const controller = new AbortController();
    let scheduled: (() => void) | undefined;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      scheduled = fn;
      return 7 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    vi.spyOn(globalThis, 'clearTimeout').mockImplementation(() => {});
    const operation = vi.fn().mockRejectedValue(new Error('transient failure'));

    const pending = executeWithJitterRetry(operation, {
      maxRetries: 1,
      baseDelayMs: 100,
      maxDelayMs: 100,
      signal: controller.signal,
    });
    await new Promise(resolve => setImmediate(resolve));
    expect(scheduled).toBeTypeOf('function');

    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('removes the abort listener once a retry delay completes normally', async () => {
    const controller = new AbortController();
    const addSpy = vi.spyOn(controller.signal, 'addEventListener');
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener');
    let attempts = 0;

    await expect(executeWithJitterRetry(async () => {
      attempts++;
      if (attempts === 1) throw new Error('transient failure');
      return 'ok';
    }, {
      maxRetries: 1,
      baseDelayMs: 1,
      maxDelayMs: 1,
      signal: controller.signal,
    })).resolves.toBe('ok');

    expect(addSpy).toHaveBeenCalledTimes(1);
    const [event, listener] = addSpy.mock.calls[0];
    expect(event).toBe('abort');
    expect(removeSpy).toHaveBeenCalledWith('abort', listener);
  });
});
