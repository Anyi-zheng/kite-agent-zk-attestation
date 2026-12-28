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

## Submitter authorization

Before advancing an epoch or invoking the verifier, `anchorAttestation` requires
the caller to be the agent's registered operator when one is set, or the owner
when no operator is registered. Registering an operator is owner-only, and
clearing it with `setAgentOperator(agentId, address(0))` restores owner-only
submission. Unauthorized callers revert with `Unauthorized` before the epoch
check.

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
