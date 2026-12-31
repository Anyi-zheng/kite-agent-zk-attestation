import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

const createFailingOperation = (failure: Error) => {
  const operation = vi.fn().mockRejectedValue(failure);
  return { operation, failure };
};

describe('executeWithJitterRetry attempt sequence', () => {
  it('passes 1-based attempts and stops consulting shouldRetry after the budget', async () => {
    const { operation, failure } = createFailingOperation(new Error('down'));
    const attempts: number[] = [];
    const shouldRetry = vi.fn((_error: unknown, attempt: number) => {
      attempts.push(attempt);
      return true;
    });

    await expect(executeWithJitterRetry(operation, {
      maxRetries: 2,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry,
    })).rejects.toBe(failure);

    expect(operation).toHaveBeenCalledTimes(3);
    expect(attempts).toEqual([1, 2]);
    expect(shouldRetry).toHaveBeenCalledTimes(2);
  });

  it('stops at the attempt where shouldRetry returns false', async () => {
    const { operation, failure } = createFailingOperation(new Error('down'));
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
