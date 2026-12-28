# Pipeline relay errors and rejections

`BatchAttestationPipeline.processBatch` treats a failing relay call as a
rejected batch item instead of aborting the batch. This page describes how
thrown relay errors and malformed relay results appear in the returned
summary. See [batch-pipeline.md](batch-pipeline.md) for the overall request,
policy, and summary contract.

## Thrown errors

If `verifyAttestationProof` throws or rejects, the pipeline records one
`rejections` entry with the reason:

```text
Relay verification error: <detail>
```

`<detail>` is the thrown `Error` message when it is non-empty. It falls back
to `Unknown error` when the thrown value is not an `Error` instance (for
example a string or a plain object) or when the `Error` message is empty.

The failing item counts toward `totalProcessed` and `rejectedCount`. For its
`agentId`/`epoch` metadata, the pipeline uses the submitted proof's values when
`agentId` is a 32-byte hex string and `computationEpoch` is a bigint; otherwise
it keeps the same zero sentinels used for schema failures (`agentId: zeroHash`,
`epoch: 0n`).

When `stopOnFirstRejection` is `true`, a thrown relay error stops the batch just
like any other rejection. Later proofs are not visited or sent to the relay,
and `totalProcessed` counts only the items reached.

## Non-object results

A relay result that is not an object (for example `null`) is also recorded as a
rejection with the reason:

```text
Relay verification error: relay returned an invalid verification result
```

Non-object results follow the same counting and `stopOnFirstRejection` rules as
thrown errors. By contrast, an object result with `valid: false` is a regular
relay rejection: its `agentId`, `epoch`, and `rejectionReason` are copied into
the summary, with `Unknown validation failure` when no reason is provided.

`test/pipeline-relay-error-detail.test.ts` locks the `Unknown error` detail
fallback and the zero-sentinel metadata for non-Error throws.
