# Local attestation lifecycle

This package composes four local steps. None of them submits a Kite Chain
transaction or provides a production proof system; callers choose and audit a
verifier and perform on-chain anchoring separately.

1. **State disclosure**: `AgentStateTree` commits ordered 32-byte action digests
   into a domain-separated Merkle root. `getInclusionPath(index)` returns the
   sibling steps for one action and `verifyInclusionPath(action, steps, root)`
   checks it against a trusted root. See
   [state-tree-format.md](state-tree-format.md).
2. **Relay verification**: `KiteZKAttestationRelay` validates the proof schema,
   rejects epochs that are not strictly greater than the cached epoch for that
   lowercase `agentId`, invokes the injected verifier with the four public
   inputs, and computes the packed attestation digest. The verifier must bind
   the proof to those inputs and return literal `true`. A relay without a
   verifier fails closed. See [proof-verifier.md](proof-verifier.md).
3. **Batch processing**: `BatchAttestationPipeline.processBatch` iterates a
   snapshot of the submitted proof array. Optional `strictEpochOrdering` checks
   increasing epochs per agent inside the batch, while `stopOnFirstRejection`
   halts on the first failure. Accepted digests and per-agent epochs are local
   summary values. See [batch-commitment-format.md](batch-commitment-format.md)
   for the separate ordered commitment helper.
4. **Archive retention**: `AttestationPrunerDaemon` stores copies of accepted
   attestation metadata and prunes entries by age, minimum epoch, and optional
   case-insensitive agent whitelist. `previewPrune(filter)` reports the same
   candidates as `prune(filter)` without changing the archive; capacity
   eviction keeps the most recent anchored timestamps.

The contract accepts the same packed digest format with its own validation and
verifier checks. Its zero `agentId` and zero `stateHash` sentinels are never
anchored, so an empty state-tree root cannot be submitted as an attestation.
See [verifier-configuration.md](verifier-configuration.md) and the repository
README for the on-chain boundary.
