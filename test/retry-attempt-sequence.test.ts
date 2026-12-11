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
});
