# Anchored records and events

A successful `anchorAttestation` call writes one record into the public
`attestations` mapping, keyed by `attestationHash`, and emits one
`AttestationAnchored` event with the same values.

`attestationHash` is `keccak256(abi.encodePacked(agentId, stateHash,
computationEpoch, x402ReceiptHash))`. The registry exposes this packed digest
as `computeAttestationDigest`; the misspelled `keppetAttestationDigest` helper
remains as a legacy ABI-compatible alias with the same result. The stored
record and event carry:

- `agentId`, `stateHash` and `x402ReceiptHash` as 32-byte identifiers.
- `computationEpoch`, strictly greater than the agent's previous epoch.
- `attestor`, the caller that submitted the proof.
- `timestamp`, the block timestamp at anchoring (stored in the record only).

`agentLatestEpoch[agentId]` advances to the accepted epoch. Another mark for
the same agent must use a strictly greater epoch and produces a separate
record; earlier records are left untouched.

Attempts that revert (zero agent or state hash, stale epoch, failed proof)
emit no event and leave `agentLatestEpoch` and existing records unchanged.
`test-contracts/anchor-record.evm.mjs` locks the stored fields, event fields
and unchanged earlier records on a local EVM.
