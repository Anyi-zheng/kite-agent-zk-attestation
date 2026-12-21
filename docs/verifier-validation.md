# Verifier address validation

`KiteAgentZKAttestation` accepts a verifier address in its constructor and in
`setVerifier`. Both paths call `_requireVerifier`, which checks that the address
has deployed bytecode. A zero address or an externally owned account therefore
reverts with the Solidity error `InvalidVerifier(address)`, and the revert data
is the normal ABI-encoded error carrying the rejected address.

The failed constructor call creates no registry. A failed `setVerifier` call
leaves the current verifier unchanged and emits no `VerifierUpdated` event.
The separate anchor-time check and verifier-rotation behavior are described in
[`verifier-configuration.md`](./verifier-configuration.md).

`test-contracts/verifier-validation.evm.mjs` locks the exact revert payload for
both rejected address kinds and checks that failed updates preserve verifier
state and event history on a private in-process EVM.
