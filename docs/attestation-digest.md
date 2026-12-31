# Attestation digest

`KiteZKAttestationRelay.computeAttestationDigest(proof)` returns

```
keccak256(abi.encodePacked(agentId, stateHash, computationEpoch, x402ReceiptHash))
```

with ABI types `bytes32`, `bytes32`, `uint256`, `bytes32`. All four values are
fixed-width, so packed encoding is unambiguous. The on-chain
`keppetAttestationDigest` helper uses the same encoding.

`zkProof` and `timestamp` are not part of the digest. `timestamp` is local
metadata, and the proof payload is verified separately before an epoch is
accepted. Invalid proofs fail schema validation and do not produce a digest.
Proofs whose fields cannot be read (such as throwing accessors or revoked
proxies) also fail with an `Invalid attestation proof:` validation error.

The test fixture in `test/relay-digest-vector.test.ts` pins the independently
computed vector:

- `agentId`: `0x` + 64 `1` hex digits
- `stateHash`: `0x` + 64 `2` hex digits
- `computationEpoch`: `42`
- `x402ReceiptHash`: `0x` + 64 `3` hex digits
- digest: `0xffdb07e2297a0fcce686f72f225c5cefe389f9fab25fe9db9b55d978322f0cad`
