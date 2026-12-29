import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

describe('executeWithJitterRetry options validation', () => {
  it.each([null, 42, 'options', [], true])(
    'rejects non-object options %s before invoking the operation',
    async (options) => {
      const operation = vi.fn().mockResolvedValue('ok');
      await expect(executeWithJitterRetry(operation, options as never))
        .rejects.toThrow('options must be an object');
      expect(operation).not.toHaveBeenCalled();
    }
  );

  it('rejects non-plain object options before invoking the operation', async () => {
    const operation = vi.fn().mockResolvedValue('ok');
    for (const options of [new Date(), new Map(), new Set(), /retry/]) {
      await expect(executeWithJitterRetry(operation, options as never))
        .rejects.toThrow('options must be an object');
    }
    expect(operation).not.toHaveBeenCalled();
  });

  it('still applies defaults when options are omitted', async () => {
    const operation = vi.fn().mockResolvedValue('ok');
    await expect(executeWithJitterRetry(operation)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('accepts a null-prototype options object', async () => {
    const operation = vi.fn().mockResolvedValue('ok');
    const options = Object.assign(Object.create(null), { maxRetries: 0 });
    await expect(executeWithJitterRetry(operation, options)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('accepts a valid options object', async () => {
    const operation = vi.fn().mockResolvedValue('ok');
    await expect(executeWithJitterRetry(operation, { maxRetries: 0, baseDelayMs: 0, maxDelayMs: 0 }))
      .resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
