# Batch attestation pipeline

`BatchAttestationPipeline` applies a `KiteZKAttestationRelay` to an ordered batch of
`AgentExecutionProof` entries. It is a local orchestration helper: it returns digests and
rejections, submits no transactions, and provides no proof system of its own.

## Construction and input snapshots

The constructor requires an object whose `verifyAttestationProof` is a function and throws a
`TypeError` otherwise. A missing or non-array `request.proofs` is rejected with a `TypeError`
before iteration starts.

Before the first asynchronous verification, the pipeline snapshots the proof list order and the
`strictEpochOrdering` / `stopOnFirstRejection` flags from the request. Mutating the caller's proof
array or those flags while a batch is awaiting verification does not change the batch being
processed.

## Batch policies

- Both flags default to `false`: every submitted proof is processed in input order (best-effort
  partial settlement).
- `strictEpochOrdering: true` requires strictly increasing `computationEpoch` values per
  `agentId` (compared case-insensitively) within the batch. A duplicate or lower epoch for an
  agent that already appeared in the same batch is rejected before relay verification with a
  `Strict ordering violation` reason.
- `stopOnFirstRejection: true` stops processing after the first rejected entry, whether it was
  rejected by the strict ordering check or by the relay. Later proofs in the batch are not
  visited, so `totalProcessed` counts only the entries that were reached.

## Summary fields

- `totalProcessed`, `acceptedCount` and `rejectedCount` count visited entries.
- `anchoredDigests` contains the relay's digest for each accepted proof, in accepted input order.
- `rejections` contains one `{ agentId, epoch, reason }` entry per rejected proof, in rejection
  order. A proof rejected by schema validation keeps the relay's zero sentinels for `agentId`
  and `epoch`. A relay result without a rejection reason falls back to `Unknown validation
  failure`.
- `perAgentLastAcceptedEpoch` maps each accepted agent ID (lowercased) to the highest epoch
  accepted in this batch; a rejected proof never creates or advances an entry. Each summary is
  scoped to its batch, while the relay keeps its own epoch cache across calls.
