import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry attempt sequence', () => {
  it('passes 1-based attempts and stops consulting shouldRetry after the budget', async () => {
    const failure = new Error('down');
    const operation = vi.fn().mockRejectedValue(failure);
    const attempts: number[] = [];

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: (_error, attempt) => { attempts.push(attempt); return true; },
    })).rejects.toBe(failure);

    expect(operation).toHaveBeenCalledTimes(3);
    expect(attempts).toEqual([1, 2]);
  });

  it('stops at the attempt where shouldRetry returns false', async () => {
    const failure = new Error('down');
    const operation = vi.fn().mockRejectedValue(failure);
    const attempts: number[] = [];

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 5,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: (_error, attempt) => { attempts.push(attempt); return attempt < 2; },
    })).rejects.toBe(failure);

    expect(operation).toHaveBeenCalledTimes(2);
    expect(attempts).toEqual([1, 2]);
  });

  it.each([
    ['string "true"', 'true'],
    ['number 1', 1],
    ['plain object', { retry: true }],
  ])('stops before a second attempt when shouldRetry returns %s', async (_label, result) => {
    const failure = { reason: 'down' };
    const operation = vi.fn(async () => {
      throw failure;
    });
    const seenAttempts: number[] = [];

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: (_error, attempt) => {
        seenAttempts.push(attempt);
        return result as never;
      },
    })).rejects.toBe(failure);

    expect(operation).toHaveBeenCalledTimes(1);
    expect(seenAttempts).toEqual([1]);
  });
});
