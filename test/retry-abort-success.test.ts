import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry abort during a successful operation', () => {
  it('returns the result of an operation that succeeds after abort', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled during successful operation');
    const operation = vi.fn(async () => {
      controller.abort(reason);
      return 'completed';
    });

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3,
      signal: controller.signal,
    } as never)).resolves.toBe('completed');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
