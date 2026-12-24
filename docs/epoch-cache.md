# Relay epoch cache

`KiteZKAttestationRelay` remembers the highest accepted `computationEpoch` for
each agent whose proof passed schema, monotonicity and verifier checks. The
cache key is the lowercased `agentId`, so hex casing does not create a second
sequence. Rejected submissions never add or update an entry.

The cache is per relay instance. Inspect it with `lastAcceptedEpoch(agentId)`
(returns `null` for an untracked agent), `knownAgentCount()`, and
`getKnownAgents()`. The latter returns a caller-owned snapshot of lowercase
agent IDs in first-acceptance order; mutating it does not affect the relay.

## Removing entries

- `forgetAgent(agentId)` removes only that agent's entry and returns `true`
  when it was tracked. Other agents keep their last accepted epochs and replay
  protection. After forgetting, the removed agent can be re-anchored from a
  fresh epoch; this intentionally reopens its replay window.
- Calling `forgetAgent` for an untracked, well-formed agent returns `false` and
  leaves every tracked agent unchanged. It still invalidates any pending local
  verifications for that agent, so their late success cannot create an entry.
- `clearKnownEpochs()` removes every agent at once, reopening the replay window
  for the whole cache, and invalidates all pending local verifications.

A pending verification that finishes after either reset is rejected instead of
updating the cache. A verification started after the reset is independent and
can establish a fresh epoch sequence for the agent.

`test/relay-epoch-cache-isolation.test.ts` locks the per-agent isolation of
`forgetAgent`, including replay and rollback rejection for an unaffected agent
and acceptance of a strictly greater epoch afterwards.
`test/epoch-cache-reset.test.ts` covers pending verifier invalidation across
`forgetAgent`, `clearKnownEpochs`, and later replacement work.
