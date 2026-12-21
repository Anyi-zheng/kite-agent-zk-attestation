# Retry error propagation

`executeWithJitterRetry` never wraps or replaces the value thrown by the
operation. The rejection reason is the exact value thrown on the final
attempt: object identity is preserved, and primitive values such as strings
are returned unchanged. Callers should not assume that a rejection is an
`Error` instance.

When provided, `shouldRetry` receives that same thrown value together with the
1-based attempt number. Returning `false` stops the loop and rethrows the
operation's value. If `shouldRetry` itself throws, its exception is discarded so
the operation's original failure is not masked.

Invalid options or a non-function operation are rejected before the operation
runs, so those validation failures never consume a retry attempt.
