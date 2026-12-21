# Relay epoch cache and concurrency

`KiteZKAttestationRelay` keeps a separate highest accepted epoch for each
`agentId` (matched case-insensitively). Verifications for different agents do
not share an epoch slot: their injected verifiers may run concurrently, finish
in any order, or fail independently without blocking or rolling back another
agent's accepted state.

For a single agent, verification is asynchronous and may overlap. The cache is
updated only after the verifier returns literal `true`, and only when the
candidate epoch is still strictly greater than the agent's current cached
epoch. A verifier that returns `false`, throws, or completes after a higher
epoch for the same agent has been cached leaves the cache unchanged. Rejected
results never create an entry for a new agent.

The cache is local to one relay instance and is not persisted or submitted to
an RPC endpoint. Callers that create multiple relay instances must treat their
epoch histories as independent. See `test/relay-agent-concurrency.test.ts` for
the cross-agent concurrency and failure-isolation checks.
