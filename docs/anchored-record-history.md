# Anchored record history

Every accepted `anchorAttestation` call appends a new record keyed by its
`attestationHash`. Anchoring a later epoch for the same agent updates
`agentLatestEpoch` and emits a new `AttestationAnchored` event without
rewriting earlier records.

Each historical record keeps its own submitted `stateHash`, `computationEpoch`,
`x402ReceiptHash`, `attestor` and block `timestamp`. A replayed or stale epoch
reverts with `StaleComputationEpoch(provided, current)` before verification,
emitting no event and leaving every stored record untouched.

`test-contracts/anchored-history.evm.mjs` locks these multi-epoch history rules
on a private in-process EVM, including the exact revert payload for a stale
replay and the unchanged earlier records and event count.
