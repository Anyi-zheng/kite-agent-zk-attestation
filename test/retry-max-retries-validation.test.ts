import { describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';

describe('executeWithJitterRetry maxRetries validation', () => {
  it.each([-1, 1.5, Infinity, -Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, '3', null])(
    'rejects invalid maxRetries %s before invoking the operation',
    async (maxRetries) => {
      const operation = vi.fn().mockResolvedValue('ok');
      await expect(executeWithJitterRetry(operation, { maxRetries: maxRetries as never }))
        .rejects.toThrow('maxRetries must be a non-negative safe integer');
      expect(operation).not.toHaveBeenCalled();
    }
  );

  it.each([0, 1, Number.MAX_SAFE_INTEGER])(
    'accepts boundary maxRetries %s without running extra attempts on success',
    async (maxRetries) => {
      const operation = vi.fn().mockResolvedValue('ok');
      await expect(executeWithJitterRetry(operation, { maxRetries })).resolves.toBe('ok');
      expect(operation).toHaveBeenCalledTimes(1);
    }
  );
});
