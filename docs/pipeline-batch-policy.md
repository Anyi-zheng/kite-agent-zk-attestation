# Batch pipeline failure policy

`BatchAttestationPipeline.processBatch` processes proofs in order and records
both local policy rejections (strict epoch-ordering violations) and rejections
returned by the relay (schema, epoch, or proof-verification failures) in
`summary.rejections`.

By default, `stopOnFirstRejection` is `false`, so the pipeline continues with
the remaining proofs and returns a best-effort summary of accepted and rejected
items. When `stopOnFirstRejection` is `true`, the pipeline stops at the first
rejection, whether it came from the local strict-ordering check or from the
relay. Proofs after that point are not sent to the relay, so `totalProcessed`
counts only the items reached before stopping.

`strictEpochOrdering` is tracked independently per lowercased `agentId` and is
evaluated for schema-valid proofs before calling the relay. Only a schema-valid
proof can advance the in-batch epoch sequence for its agent; a malformed entry
is still passed to the relay so its schema rejection is recorded and does not
set the sequence watermark for later proofs. A local ordering rejection
therefore does not invoke `verifyAttestationProof`, while a relay rejection
still consumes the item and appears in the summary with the relay's metadata
and rejection reason.
