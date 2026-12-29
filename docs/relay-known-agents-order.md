# Relay known-agent listing order

`KiteZKAttestationRelay.getKnownAgents()` returns a caller-owned snapshot of the
tracked agent IDs, lowercased, in first-acceptance order. Under concurrent
verifications that order follows completion of the accepted proof rather than
submission order: pending and rejected submissions are not listed, and an agent
that is forgotten and later re-accepted moves to the end of the list.

The returned array is a copy, so mutating it does not change the relay's epoch
cache. See `test/relay-known-agents-acceptance-order.test.ts` for the
concurrent completion-order, rejection, and re-acceptance checks.
