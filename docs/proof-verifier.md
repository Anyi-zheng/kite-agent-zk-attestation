# Explicit proof verification

`verifyAttestationProof` no longer treats payload length as proof validity.
Constructing the relay without a second argument now returns an invalid result.
Supply a verifier that checks the selected proof system and binds the proof to
all four public inputs. A verifier returning false, throwing, or returning any
value other than true leaves the epoch cache unchanged.

The proof schema also rejects a zero `agentId` or `stateHash`. The registry
reserves both values as sentinels and reverts with `EmptyAgentId` or
`EmptyStateHash`, so accepting them locally would report a proof as valid even
though it can never be anchored on-chain.

Before validation, `verifyAttestationProof` and `computeAttestationDigest` parse
the payload through `AgentExecutionProofSchema`. The schema copies the known
proof fields into a fresh object and drops any unrecognized properties, so
extra caller fields cannot change the digest or reach the verifier callback.
The verifier receives that frozen parsed proof and the frozen four-slot public
inputs derived from it.

The injected `() => true` functions in tests are fixtures, not production
verifiers. This proposal does not provide a Groth16 circuit or verification key.
An application must select and audit those independently before using the API
as cryptographic evidence. Accepted digests and the batch `anchoredDigests`
collection remain local results; no transaction is submitted or confirmed.

Pending verifications are not listed in the epoch cache until the verifier
returns literal `true`. While a verification is awaiting its verifier,
`knownAgentCount()` and `lastAcceptedEpoch(agentId)` reflect only previously
accepted entries; a pending proof or a rejected proof never creates a cache
entry. Once accepted, the agent appears in `getKnownAgents()` and its epoch is
visible to both inspection helpers.

This is an intentional behavior change for callers that previously relied on
mock validation. The missing-verifier result is fail-closed, rather than a
fallback to the former mock. Concurrent completions cannot move epochs back.

Two concurrent submissions for the same agent and epoch also race to acceptance:
at most one is accepted, and the losing submission fails revalidation without
replacing the accepted epoch.

`agentId` is a `bytes32`, so its hex casing carries no meaning. The attestation
digest and the epoch cache key are case-insensitive: replaying the same proof
with only the agent ID case changed is rejected as an epoch replay, and
`lastAcceptedEpoch` and `forgetAgent` accept either case.

## Batch rejection reporting

`BatchAttestationPipeline` copies each rejected relay result's `agentId` and
`epoch` into `summary.rejections`. When a relay result omits
`rejectionReason`, the pipeline records the fallback string
`Unknown validation failure`, so every rejection entry still carries a reason.
The test suite locks this fallback in
`test/pipeline-rejection-fallback.test.ts`.

```