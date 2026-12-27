# Execution proof schema

`AgentExecutionProofSchema` is the validation boundary shared by the relay,
optimizer, batch pipeline policy, and JSON proof codec. It accepts only the
known proof fields and copies them into a fresh object, so unrecognized
properties cannot change a digest or reach a verifier callback.

## Fields

| Field | Rule |
|---|---|
| `agentId` | `0x`-prefixed 32-byte hex string (64 hex digits, 66 characters total); the zero sentinel is rejected. |
| `stateHash` | `0x`-prefixed 32-byte hex string; the zero sentinel is rejected because an empty tree root can never be anchored. |
| `computationEpoch` | `bigint` from `1` through `2^256 - 1` inclusive. |
| `x402ReceiptHash` | `0x`-prefixed 32-byte hex string. The zero value is accepted for consistency with the on-chain registry's sentinel rules. |
| `zkProof` | Non-empty `0x`-prefixed hex string of whole bytes (an even number of hex digits). |
| `timestamp` | Optional positive safe integer (`1` through `2^53 - 1`). It is local metadata only: it is not part of the attestation digest or verifier public inputs. |

Hex fields are case-insensitive. Extra or unknown fields are dropped during
schema parsing and do not affect the digest, public inputs, or optimizer
commitments.

`AgentExecutionProofSchema.safeParse` is the non-throwing check. The relay
uses it to turn schema failures into an invalid result with zero `agentId`,
zero `digest`, zero `epoch` sentinels and a `Schema validation failed:` reason.
Helpers that derive bytes from a proof (`computeAttestationDigest`,
`generateVerifierPublicInputs`, and optimizer methods) throw an
`Invalid attestation proof: ...` error instead.

## JSON transport

JSON has no `bigint` type, so persisted proofs encode `computationEpoch` as a
canonical positive decimal string. Use `serializeAgentExecutionProof` and
`deserializeAgentExecutionProof` rather than JSON strings and `BigInt` by hand;
the codec enforces the schema bounds and restores the epoch as a `bigint`.

```json
{
  "agentId": "0x1111111111111111111111111111111111111111111111111111111111111111",
  "stateHash": "0x2222222222222222222222222222222222222222222222222222222222222222",
  "computationEpoch": "42",
  "x402ReceiptHash": "0x3333333333333333333333333333333333333333333333333333333333333333",
  "zkProof": "0x1234",
  "timestamp": 1700000000000
}
```

After deserialization the proof object carries `computationEpoch: 42n`; the
optional `timestamp` may be omitted entirely, and serialization omits it when
absent. Unknown keys in a stored JSON object are stripped on both paths.
