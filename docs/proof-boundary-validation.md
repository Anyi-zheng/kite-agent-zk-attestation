# Proof validation at relay boundaries

The relay exposes three methods that consume an untrusted proof payload:
`verifyAttestationProof`, `computeAttestationDigest` and
`generateVerifierPublicInputs`. All three first parse the payload through
`AgentExecutionProofSchema`, so a malformed field is rejected before any digest
is computed, any verifier public inputs are encoded, or the injected verifier
is called.

- `computeAttestationDigest` and `generateVerifierPublicInputs` are synchronous
  helpers. A schema failure throws an `Invalid attestation proof: ...` error
  that names the failing field path.
- `verifyAttestationProof` is a fail-closed verification boundary. A schema
  failure resolves to `valid: false` with the zero `attestationDigest` and
  `agentId` sentinels and `epoch: 0n`, and never invokes the configured
  verifier.
- Valid proofs are copied into a fresh object with unknown fields dropped.
  The verifier receives the frozen parsed proof and frozen four-slot public
  inputs; `timestamp` remains local metadata and is excluded from the digest
  and public inputs.

`test/relay-proof-boundary-parity.test.ts` locks the shared validation
behavior and the fail-closed zero-sentinel result.
