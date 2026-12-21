/** Largest delay setTimeout supports; larger values fire after ~1ms instead. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Return false to stop retrying and rethrow the error immediately. */
  shouldRetry?: (err: unknown, attempt: number) => boolean;
}

/**
 * Runs `operation`, retrying synchronous throws and rejected promises up to
 * `maxRetries` times with jittered exponential backoff. A synchronously
 * returned value resolves like a promise result without scheduling a retry.
 */
export async function executeWithJitterRetry<T>(
  operation: () => T | Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const { maxRetries = 3, baseDelayMs = 200, maxDelayMs = 3000, shouldRetry } = options;

  if (typeof operation !== 'function') {
    throw new TypeError('operation must be a function');
  }
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError('maxRetries must be a non-negative safe integer');
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new RangeError('baseDelayMs must be a non-negative finite number');
  }
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < 0) {
    throw new RangeError('maxDelayMs must be a non-negative finite number');
  }

  if (shouldRetry !== undefined && typeof shouldRetry !== 'function') {
    throw new TypeError('shouldRetry must be a function');
  }

  let attempt = 0;

  while (true) {
    try {
      return await operation();
    } catch (err) {
      attempt++;
      if (attempt > maxRetries) throw err;
      if (shouldRetry) {
        let retry: boolean;
        try {
          retry = shouldRetry(err, attempt);
        } catch {
          // A faulty predicate must not mask the operation's own failure.
          throw err;
        }
        if (!retry) throw err;
      }
      // Cap the exponent: 2 ** attempt overflows to Infinity past 1023, and
      // 0 * Infinity would otherwise produce a NaN delay.
      const expDelay = Math.min(maxDelayMs, MAX_TIMER_DELAY_MS, baseDelayMs * Math.pow(2, Math.min(attempt, 52)));
      const jittered = Math.floor(Math.random() * expDelay);
      await new Promise(resolve => setTimeout(resolve, jittered));
    }
  }
}
