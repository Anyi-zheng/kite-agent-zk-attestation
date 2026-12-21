# Verifier failure handling during anchoring

`anchorAttestation` treats proof verification as a fail-closed boundary. It
rejects local inputs first (`EmptyAgentId`, `EmptyStateHash`, stale epochs, and
the existing attestation digest), then rechecks that the configured verifier
still has code and calls `verifyProof`.

The registry also requires a well-formed Solidity `bool` response from the
verifier. A verifier that reverts causes the anchor call to revert. Empty
return data, return data shorter than one ABI word, and a 32-byte word that is
not encoded as `0` or `1` are rejected by Solidity's ABI decoding, so the
anchor call reverts as well. The registry does not coerce those responses into
a proof failure or continue to storage writes.

Because the revert aborts the whole call, no `AttestationAnchored` event is
emitted and neither the stored attestation nor `agentLatestEpoch` changes.
Callers must treat any anchor revert as unanchored, regardless of whether the
revert came from the verifier, the verifier's ABI decoder, or the registry's
own checks.

`test-contracts/verifier-malformed-response.evm.mjs` locks this behavior on a
private in-process EVM with empty, short, and invalid-boolean verifier return
data, alongside a control proving a well-formed response still anchors. These
are local contract tests only; no live-chain transaction is involved.
