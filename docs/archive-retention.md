# Archive retention and pruning

`AttestationPrunerDaemon` keeps a bounded in-memory archive of anchored
attestations and removes entries by age, epoch threshold, or agent whitelist.
`prune(filter)` applies the removal to the archive; `previewPrune(filter)`
evaluates the same rules and returns the report without modifying it.

## Recording entries

The constructor takes `defaultMaxAgeMs` (default `86_400_000`, a non-negative
finite number) and an optional `maxRetainedCapacity` (a positive safe integer).

Each `recordAttestation(entry)` validates its input before copying it into the
archive. `agentId` and `attestationDigest` must be `0x`-prefixed hex strings,
`epoch` must be a bigint from `1` through `2^256 - 1`, and `anchoredTimestamp`
must be a positive finite number. Returned records are copies, so changing a
record returned by `getRecords()` or `getRecordsByAgent()` does not affect the
archive. Agent lookups are case-insensitive.

When `maxRetainedCapacity` is set, recording beyond the limit evicts the entry
with the smallest `anchoredTimestamp`. If several entries share that timestamp,
the earliest inserted one is evicted first. A newly recorded entry that is
older than every retained entry is evicted immediately.

`getTrackedAgents()` lists the distinct `agentId` values currently present in
the archive. IDs are lowercased and sorted, and the returned array is a fresh
snapshot, so mutating it does not affect the archive. Pruning or capacity
eviction removes an agent from this list once it has no records left.

## Pruning filters

- `maxAgeMs` overrides the constructor default. It must be a non-negative
  finite number. An entry expires by age only when
  `now - anchoredTimestamp > maxAgeMs`; an entry exactly at the boundary is
  retained, and future timestamps are retained.
- `retentionEpochThreshold` must be a non-negative bigint. Entries with
  `epoch < retentionEpochThreshold` are expired by epoch; entries at or above
  the threshold are not.
- `targetAgentIds` is an optional whitelist of hex agent IDs matched
  case-insensitively. Only entries for a listed agent are eligible for
  pruning; other agents are retained regardless of age or epoch. An empty
  whitelist therefore prunes nothing.

Within the eligible agents, an entry is pruned when either the age or the
epoch condition matches. Invalid filter values throw before the archive is
modified.

## Reports and previews

Both methods return `scannedCount`, `prunedCount`, `retainedCount`, and
`prunedEpochs` in archive order with the original `agentId` casing. A preview
is a snapshot of the archive and clock at call time: later appends, elapsed
time, or a later prune can produce a different report. Epochs in the report
are bigints, so JSON output needs a replacer such as the one in
[`examples/preview-pruning.cjs`](../examples/preview-pruning.cjs).
