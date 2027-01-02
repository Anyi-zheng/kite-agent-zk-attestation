# Verifier configuration

The registry requires a deployed verifier contract at construction and on every
update. A zero address or an externally owned account is rejected. The anchor
path rechecks code presence and always invokes verification before writing a
record or changing the latest epoch. Only the owner can change the verifier.
If the configured verifier has no code when a proof is anchored,
`anchorAttestation` reverts with `InvalidVerifier`; a verifier that reverts also
leaves the record and latest epoch unchanged.
`test-contracts/verifier-code-presence.evm.mjs` covers both paths.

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
Unset agents have a latest epoch of zero, so an initial submission must use a
positive epoch; epoch zero reverts with `StaleComputationEpoch(0, 0)`.
These properties are covered by `test-contracts/verifier.evm.mjs` and
`test-contracts/anchor-inputs.evm.mjs`.

## Verifier rotation

After the owner calls `setVerifier` with a deployed contract, `anchorAttestation`
uses only the new verifier. The old verifier is no longer consulted, and the
change emits `VerifierUpdated(oldVerifier, newVerifier)`. Proofs already anchored
stay recorded. `test-contracts/verifier.evm.mjs` covers this path.

## Verifier inputs

`anchorAttestation` forwards the submitted `zkProof` bytes unchanged together with
the four public inputs, in the same order as the TypeScript relay's
`generateVerifierPublicInputs`:

`[uint256(agentId), uint256(stateHash), computationEpoch, uint256(x402ReceiptHash)]`

A configured verifier must bind both the proof bytes and all four inputs. A mismatch
in any of them must reject the anchor without writing a record or advancing the
agent's latest epoch. `test-contracts/verifier-inputs.evm.mjs` locks this forwarding.

## Read-only verification

`IKiteVerifier.verifyProof` is declared `view`, so `anchorAttestation` invokes
the configured verifier with a `STATICCALL`. A verifier cannot write storage,
emit events, or change registry state during verification; such an attempt
reverts the whole anchor call without recording an attestation or advancing the
latest epoch. `test-contracts/verifier-static-call.evm.mjs` locks this behavior.

## Reading this document

When configuring a deployment, treat the sections above as a checklist:

1. Deploy and audit a verifier that implements the expected proof system, then
   point the registry at it with `setVerifier` (or the constructor argument).
2. Confirm the verifier binds the proof bytes and all four public inputs in the
   order listed under "Verifier inputs".
3. Expect `InvalidVerifier` when the configured address has no code, and
   `StaleComputationEpoch` when the submitted epoch is not strictly greater than
   the agent's latest epoch; in both cases no record is written and the latest
   epoch is unchanged.
4. Remember that rotating the verifier only affects future anchors; already
   anchored proofs remain recorded.
