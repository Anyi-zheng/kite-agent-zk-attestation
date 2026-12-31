# Legacy `foldProofs` compatibility

`SnarkRecursionOptimizer.foldProofs(proofs)` is deprecated and retained only
for callers that still read its legacy `RecursiveBatchNode` fields. It does
not compress proofs or perform recursive proving. The returned node is a
compatibility view of the same ordered v1 batch commitment produced by
`commitProofs(proofs)`:

- `nodeId` is the batch commitment.
- `aggregatedProof` is the same batch commitment, never a recursive SNARK.
- `depth` is always `0`.
- `subProofDigests` is the ordered list of item digests, identical to
  `commitProofs(proofs).proofDigests`.

Like `commitProofs`, it validates each proof through the proof schema and
rejects malformed proofs or an empty proof set. New callers should use
`commitProofs` and see [batch-commitment-format.md](batch-commitment-format.md)
for the commitment layout and migration rules.

Run the local example after building the package:

```sh
npm run build
node examples/fold-proofs-legacy.cjs
node examples/fold-proofs-legacy.cjs proofs.json
```

The example accepts an optional JSON file containing a non-empty array of
serialized proofs. Each `computationEpoch` is a canonical positive decimal
string restored with `BigInt`, so epochs above JavaScript's safe integer range
survive JSON transport. The printed report includes the legacy node, the
`commitProofs` result, and whether the legacy fields match the commitment.
