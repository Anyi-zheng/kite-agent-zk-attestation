/** Largest delay setTimeout supports; larger values fire after ~1ms instead. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Return false to stop retrying and rethrow the error immediately. */
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  /**
   * Stop before the next attempt or cancel a pending retry delay when aborted.
   * An already running operation is not cancelled and its eventual result is returned.
   */
  signal?: AbortSignal;
}

function abortReason(signal: AbortSignal): unknown {
  // Snapshot reason once: getter-backed signal objects must not be observed twice.
  const reason = signal.reason;
  if (reason !== undefined) return reason;
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === 'object' && value !== null
    && typeof (value as AbortSignal).aborted === 'boolean'
    && typeof (value as AbortSignal).addEventListener === 'function'
    && typeof (value as AbortSignal).removeEventListener === 'function';
}

function waitForDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise(resolve => setTimeout(resolve, ms));
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortReason(signal));
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function executeWithJitterRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const { maxRetries = 3, baseDelayMs = 200, maxDelayMs = 3000, shouldRetry, signal } = options;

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
  if (signal !== undefined && !isAbortSignal(signal)) {
    throw new TypeError('signal must be an AbortSignal');
  }

  let attempt = 0;

  while (true) {
    if (signal?.aborted) throw abortReason(signal);
    try {
      return await operation();
    } catch (err) {
      attempt++;
      if (signal?.aborted) throw abortReason(signal);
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
      if (signal?.aborted) throw abortReason(signal);
      // Cap the exponent: 2 ** attempt overflows to Infinity past 1023, and
      // 0 * Infinity would otherwise produce a NaN delay.
      const expDelay = Math.min(maxDelayMs, MAX_TIMER_DELAY_MS, baseDelayMs * Math.pow(2, Math.min(attempt, 52)));
      const jittered = Math.floor(Math.random() * expDelay);
      await waitForDelay(jittered, signal);
    }
  }
}
