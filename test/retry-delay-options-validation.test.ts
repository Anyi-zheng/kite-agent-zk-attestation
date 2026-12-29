import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

describe('executeWithJitterRetry delay option validation', () => {
  it.each([-1, -0.5, Infinity, -Infinity, NaN, '10', null])(
    'rejects invalid baseDelayMs %s before invoking the operation',
    async (baseDelayMs) => {
      const operation = vi.fn().mockResolvedValue('ok');
      await expect(executeWithJitterRetry(operation, { baseDelayMs: baseDelayMs as never }))
        .rejects.toThrow('baseDelayMs must be a non-negative finite number');
      expect(operation).not.toHaveBeenCalled();
    }
  );

  it.each([-1, -0.5, Infinity, -Infinity, NaN, '10', null])(
    'rejects invalid maxDelayMs %s before invoking the operation',
    async (maxDelayMs) => {
      const operation = vi.fn().mockResolvedValue('ok');
      await expect(executeWithJitterRetry(operation, { maxDelayMs: maxDelayMs as never }))
        .rejects.toThrow('maxDelayMs must be a non-negative finite number');
      expect(operation).not.toHaveBeenCalled();
    }
  );

  it('accepts fractional finite delays at the lower bound', async () => {
    const operation = vi.fn().mockResolvedValue('ok');
    await expect(executeWithJitterRetry(operation, { maxRetries: 0, baseDelayMs: 0.5, maxDelayMs: 1.5 }))
      .resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
