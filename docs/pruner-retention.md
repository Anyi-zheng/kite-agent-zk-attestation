# Pruner retention rules

`AttestationPrunerDaemon.previewPrune(filter)` and `prune(filter)` evaluate the
same rules against the current archive and clock. `previewPrune` only returns
the report; `prune` also rebuilds the archive from the retained entries in their
original order.

- `targetAgentIds`, when provided, limits evaluation to records whose `agentId`
  matches an entry case-insensitively. Records for other agents are always
  retained, even when they exceed the age or epoch limits. An empty whitelist
  evaluates no records and retains the whole archive.
- For evaluated records, `maxAgeMs` and `retentionEpochThreshold` are combined
  with OR, not AND. A record is pruned when it is older than `maxAgeMs`
  (`now - anchoredTimestamp > maxAgeMs`, defaulting to `defaultMaxAgeMs`) or
  when `epoch < retentionEpochThreshold`. Exceeding either limit is enough.
- Age equality is retained, and future timestamps are retained because their
  computed age is not greater than `maxAgeMs`.
- `prunedEpochs` lists one `{ agentId, epoch }` item per pruned record in archive
  order. `scannedCount` covers the entire archive and
  `retainedCount = scannedCount - prunedCount`.
- Capacity eviction happens only while ingesting entries in `recordAttestation`;
  neither `prune` nor `previewPrune` evicts entries by capacity.

Filter validation runs before the archive is modified, so an invalid filter
throws without pruning or previewing any record. This guarantees that a failed
validation never partially mutates the archive.

`test/pruner-filter-combination.test.ts` locks the whitelist scope, the OR
combination of age and epoch limits, and the age boundary.
