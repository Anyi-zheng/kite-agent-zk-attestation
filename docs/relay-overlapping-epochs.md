# Overlapping same-agent epochs

`KiteZKAttestationRelay.verifyAttestationProof` accepts overlapping asynchronous
verifications for the same agent. When a lower pending epoch completes first,
its result is accepted and becomes the cached epoch; a higher pending epoch
that completes later is still strictly greater and can also be accepted. If a
higher epoch completes first, the lower or equal completion is rejected. The
cache therefore never moves backward regardless of completion order. Rejected
results never create a cache entry for a new agent.

`test/relay-overlapping-epochs.test.ts` locks the lower-then-higher completion
order and the resulting highest cached epoch.
