import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry zero retry budget', () => {
  it('throws the first failure without consulting shouldRetry or retrying', async () => {
    const failure = new Error('down');
    const shouldRetry = vi.fn(() => true);
    const operation = vi.fn().mockRejectedValue(failure);

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 0,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry,
    })).rejects.toBe(failure);

    expect(operation).toHaveBeenCalledTimes(1);
    expect(shouldRetry).not.toHaveBeenCalled();
  });
});
