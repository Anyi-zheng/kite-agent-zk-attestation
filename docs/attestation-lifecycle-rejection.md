# Rejected proofs in the local attestation lifecycle

This page complements
[attestation-lifecycle.md](attestation-lifecycle.md) by describing what happens
when a proof is rejected before it reaches `anchoredDigests` or the archive.

## Two rejection result shapes

`KiteZKAttestationRelay.verifyAttestationProof` distinguishes schema failures
from later verification rejections:

- A payload rejected by `AgentExecutionProofSchema` has no trustworthy proof
  identity. The result uses the bytes32 zero sentinel for `attestationDigest`
  and `agentId`, with `epoch: 0n`.
- Rejections after schema validation, such as an epoch replay or a verifier
  returning false or throwing, keep the parsed proof's `agentId`, `epoch` and
  computed digest to describe the rejected attempt. They never update the
  relay's epoch cache.

See [attestation-results.md](attestation-results.md) for the complete result
contract.

## Pipeline and archive boundaries

`BatchAttestationPipeline` adds only accepted results to `anchoredDigests`.
Rejected items are reported in `rejections` and never create a
`perAgentLastAcceptedEpoch` entry. Callers should feed accepted digests to
`AttestationPrunerDaemon`, not rejected results.

Because a failed verifier call does not consume the epoch, the same proof and
epoch can be retried after the verifier accepts it. The end-to-end rejection
paths above are covered by `test/attestation-lifecycle-rejection.test.ts`.
