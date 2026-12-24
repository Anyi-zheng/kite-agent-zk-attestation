import { describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry error propagation', () => {
  it('rejects with the exact thrown object after retries are exhausted', async () => {
    const thrown = { reason: 'temporary failure', attempts: 0 };
    let attempts = 0;

    const rejected = await executeWithJitterRetry(async () => {
      attempts++;
      thrown.attempts = attempts;
      throw thrown;
    }, { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 }).then(
      () => null,
      (error) => error
    );

    expect(rejected).toBe(thrown);
    expect(attempts).toBe(3);
    expect(thrown.attempts).toBe(3);
  });

  it('preserves primitive thrown values and passes them unchanged to shouldRetry', async () => {
    const seen: Array<{ error: unknown; attempt: number }> = [];
    let attempts = 0;

    const rejected = await executeWithJitterRetry(async () => {
      attempts++;
      throw 'temporary-failure';
    }, {
      maxRetries: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: (error, attempt) => {
        seen.push({ error, attempt });
        return attempt < 2;
      },
    }).then(
      () => null,
      (error) => error
    );

    expect(rejected).toBe('temporary-failure');
    expect(attempts).toBe(2);
    expect(seen).toEqual([
      { error: 'temporary-failure', attempt: 1 },
      { error: 'temporary-failure', attempt: 2 },
    ]);
  });

  it('does not mask the operation error when shouldRetry throws', async () => {
    const operationError = { reason: 'operation failed' };
    const shouldRetry = vi.fn(() => {
      throw new Error('predicate failed');
    });

    await expect(executeWithJitterRetry(async () => {
      throw operationError;
    }, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry,
    })).rejects.toBe(operationError);
    expect(shouldRetry).toHaveBeenCalledTimes(1);
  });
});
