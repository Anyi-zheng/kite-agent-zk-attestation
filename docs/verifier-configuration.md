# Verifier configuration

The registry requires a deployed verifier contract at construction and on every
update. A zero address or an externally owned account is rejected. The anchor
path rechecks code presence and always invokes verification before writing a
record or changing the latest epoch. Only the owner can change the verifier;
other callers revert with `Unauthorized()` and emit no `VerifierUpdated` event.
If the configured verifier has no code when a proof is anchored,
`anchorAttestation` reverts with `InvalidVerifier`; a verifier that reverts also
leaves the record and latest epoch unchanged.
`test-contracts/verifier-code-presence.evm.mjs` covers both paths, and
`test-contracts/verifier-owner-only.evm.mjs` locks the owner-only update and
post-transfer authorization.

This intentionally removes the implicit zero-address bypass. Deploy tests with
`MockGroth16Verifier` rather than disabling verification. That mock is not a
production verifier; code presence is a configuration check and does not prove
the configured contract implements a correct proof system. Production still
requires an independently selected, audited verifier and matching circuit.

These source changes do not upgrade an existing deployment or establish the
provenance of addresses in the README. Existing deployments need a separately
reviewed migration. No live-chain transaction is part of this proposal.

## Epoch monotonicity

Each `agentId` has its own latest epoch. `anchorAttestation` reverts with
`StaleComputationEpoch` unless the submitted epoch is strictly greater than that
agent's latest epoch, so replaying an anchored epoch or submitting a lower,
previously unused one is rejected before the verifier is called and leaves
state unchanged. Epoch sequences of different agents do not affect each other.
These properties are covered by `test-contracts/verifier.evm.mjs`.

## Verifier rotation

After the owner calls `setVerifier` with a deployed contract, `anchorAttestation`
uses only the new verifier. The old verifier is no longer consulted, and the
change emits `VerifierUpdated(oldVerifier, newVerifier)`. Proofs already anchored
stay recorded. `test-contracts/verifier.evm.mjs` covers this path.
