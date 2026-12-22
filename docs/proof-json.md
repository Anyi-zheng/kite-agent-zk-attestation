# Proof JSON transport

`serializeAgentExecutionProof(proof)` and
`deserializeAgentExecutionProof(serialized)` are exported from the package
entrypoint for moving execution proofs through JSON.

JSON has no `bigint`, so a proof's `computationEpoch` cannot be serialized
directly. The serializer validates the proof with the same schema used by the
relay, then writes `computationEpoch` as a canonical positive decimal string.
All other fields keep their names and values, and the optional `timestamp` is
included only when present.

The deserializer requires an object and requires `computationEpoch` to be a
canonical positive decimal string with no sign, whitespace or leading zeroes.
It restores the bigint and validates the result against the proof schema,
including the uint256 epoch bounds, the non-zero `agentId` and `stateHash`
sentinels, 32-byte hash widths, whole-byte `zkProof` payloads and safe-integer
timestamps. Unrecognized fields are dropped, so extra JSON keys do not affect
the restored proof or its digest.

Malformed schema input is rejected with the schema error; non-object serialized
input throws `TypeError('Serialized proof must be an object')`. The helpers do
not verify the ZK proof or change the attestation digest.
