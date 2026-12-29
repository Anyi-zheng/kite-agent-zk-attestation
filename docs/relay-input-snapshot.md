# Relay verification input snapshots

`KiteZKAttestationRelay.verifyAttestationProof` validates and snapshots the
submitted proof fields before awaiting the verifier. Each field is read once,
so later edits to the caller's proof object or getters that return different
values on rereads cannot change the digest, the verifier public inputs, or the
accepted epoch for that verification. Verifiers still receive a frozen snapshot
and cannot mutate it.

`test/relay-input-snapshot.test.ts` locks this isolation.
