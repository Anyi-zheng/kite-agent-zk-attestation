# Relay cache agent ID validation

`KiteZKAttestationRelay.lastAcceptedEpoch(agentId)` and
`KiteZKAttestationRelay.forgetAgent(agentId)` only accept a 32-byte
`0x`-prefixed hex string. Uppercase and lowercase hex digits are both accepted
and normalized to the lowercase cache key, so casing never creates a second
sequence for the same agent.

Validation happens before any cache or pending-verification state is read or
changed. Missing `0x` prefixes, short or long values, odd-length hex,
non-hex characters, surrounding whitespace, trailing newlines, and an uppercase
`0X` prefix all throw the same `agentId must be a 32-byte hex string` error.
The value is not trimmed or coerced, and an invalid `forgetAgent` call does not
delete pending verifications or disturb accepted epochs. `lastAcceptedEpoch`
likewise rejects malformed input instead of reporting `null` as if an unknown
agent had been queried.

`test/relay-cache-agent-id-format.test.ts` locks the malformed-input matrix and
the state-isolation guarantee for invalid deletion attempts.
