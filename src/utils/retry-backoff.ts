/** Largest delay setTimeout supports; larger values fire after ~1ms instead. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Return (or resolve) true to retry; any other value rethrows the error immediately. */
  shouldRetry?: (err: unknown, attempt: number) => boolean | Promise<boolean>;
}

export async function executeWithJitterRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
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
        const predicateSignal = (options as RetryOptions & { signal?: AbortSignal }).signal;
        const throwIfPredicateAborted = (): void => {
          if (!predicateSignal?.aborted) return;
          const reason = predicateSignal.reason;
          if (reason !== undefined) throw reason;
          const abortError = new Error('The operation was aborted');
          abortError.name = 'AbortError';
          throw abortError;
        };
        let retry: unknown;
        try {
          // Await the predicate so an async result cannot be mistaken for a truthy promise.
          retry = await shouldRetry(err, attempt);
        } catch {
          throwIfPredicateAborted();
          // A faulty predicate must not mask the operation's own failure.
          throw err;
        }
        throwIfPredicateAborted();
        // Only a literal true permits another attempt; non-boolean return values stop.
        if (retry !== true) throw err;
      }
      // Cap the exponent: 2 ** attempt overflows to Infinity past 1023, and
      // 0 * Infinity would otherwise produce a NaN delay.
      const expDelay = Math.min(maxDelayMs, MAX_TIMER_DELAY_MS, baseDelayMs * Math.pow(2, Math.min(attempt, 52)));
      const jittered = Math.floor(Math.random() * expDelay);
      await new Promise(resolve => setTimeout(resolve, jittered));
    }
  }
}
