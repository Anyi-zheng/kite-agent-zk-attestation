# Retry with jitter backoff

`executeWithJitterRetry(operation, options?)` runs a synchronous or
asynchronous operation and retries thrown errors and rejected promises with a
randomized delay. It does not deduplicate work: a caller must ensure the
operation is safe to run again.

## Defaults

| Option | Default | Meaning |
|---|---|---|
| `maxRetries` | `3` | Retries after the initial call; up to 4 attempts total |
| `baseDelayMs` | `200` | Starting delay before exponential growth |
| `maxDelayMs` | `3000` | Upper bound on the pre-jitter delay |
| `shouldRetry` | none | Optional predicate; returning false stops retrying and rethrows the operation error |
| `signal` | none | Optional `AbortSignal`; cancels pending retry work and rejects with the abort reason |

`maxRetries` must be a non-negative safe integer. `baseDelayMs` and `maxDelayMs`
must be non-negative finite numbers. Invalid options are rejected before the
operation is invoked. A synchronous return value resolves like a promise
result without scheduling a timer, while a synchronous throw is retried the
same way as a rejected promise.

## Cancellation

When `signal` is provided, an already-aborted signal rejects with the abort
reason before the operation runs. Aborting after a failed attempt or during
the backoff delay clears any pending timer and rejects with the abort reason
instead of retrying. An operation already in progress is not cancelled; if it
eventually succeeds, its result is returned even if the signal aborted while
it was running.

## Attempt and delay calculation

Attempts are numbered from 1 for the retries after the initial call. After a
failed attempt `n` (where `n <= maxRetries`), the delay is:

```text
expDelay = min(maxDelayMs, 2_147_483_647, baseDelayMs * 2^min(n, 52))
delay    = floor(Math.random() * expDelay)
```

The `2_147_483_647` ms cap keeps the value inside the `setTimeout` range, and
the exponent cap avoids `Infinity`/`NaN` for large retry budgets. Jitter is
sampled below `expDelay`, so a scheduled delay never exceeds the configured
`maxDelayMs` or the timer maximum.

With the defaults and `Math.random() = 0.5`, the first three delays are 200,
400, and 800 ms. When the final attempt fails, the operation error is rethrown
without scheduling another timer. If `shouldRetry` throws, the operation's
error is rethrown instead of the predicate's error.
