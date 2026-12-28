# Attestation result metadata

`KiteZKAttestationRelay.verifyAttestationProof` returns an
`AttestationVerificationResult`. Its identity fields depend on how far the
submitted proof got through validation.

## Schema rejection

When `AgentExecutionProofSchema` rejects the input, no trustworthy proof
identity exists. The result is `valid: false` with `attestationDigest` and
`agentId` set to the bytes32 zero sentinel and `epoch: 0n`.

Callers must not treat those zero values as a real agent or digest. They only
mean that the payload never reached proof validation.

## Rejection after schema validation

Epoch rollback or replay, a missing verifier, a verifier that returns false and
a verifier that throws all return `valid: false` with the digest computed from
the submitted proof plus that proof's parsed `epoch` and `agentId`.

These values describe the rejected attempt and are safe to log or correlate
with off-chain records. They do not mean the proof was accepted: the epoch
cache is unchanged and only `valid: true` updates it.

## Accepted proof

A `valid: true` result carries the accepted digest, epoch and agent ID, and the
relay records the epoch for that agent. The digest uses the same packed encoding
as the registry's `anchorAttestation`, so accepted values can be compared with
on-chain attestation IDs.

Schema failures are the only results that use zero sentinels; later rejections
always keep the submitted identity. Only a zero `agentId` or `stateHash` is a
reserved sentinel that the schema rejects; a proof with a zero
`x402ReceiptHash` stays valid, matching the registry, and its digest and
fourth verifier public input both carry that zero bytes32.
`test/attestation-result-metadata.test.ts` locks the rejection metadata split,
and `test/proof-schema-x402-receipt.test.ts` locks the receipt-hash boundary.
