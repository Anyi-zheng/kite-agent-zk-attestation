# Proof batch commitments v1

This module produces an ordered commitment to proof bytes and public inputs. It does not verify those proofs, produce a recursive SNARK, or reduce the proof bytes needed for verification.

## Quick reference

| Helper | Purpose |
| --- | --- |
| `commitProofs(proofs)` | Build the ordered batch commitment from complete proofs. |
| `computeProofItemDigest(proof)` | Hash a single proof to its v1 item digest. |
| `computeBatchCommitment(proofDigests)` | Hash a stored ordered digest list. |
| `foldProofs(proofs)` | Legacy-shaped wrapper; `aggregatedProof` and `nodeId` both hold the commitment, `depth` is zero. |
| `evaluateCompression(proofs)` | Report byte counts, ratio and recursion depth (always zero here). |

## Digest construction

Each item digest is keccak256(abi.encode(itemDomain, agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof)), with types bytes32, bytes32, bytes32, uint256, bytes32, bytes. itemDomain is keccak256 of UTF-8 kite-proof-item-v1. The batch commitment is keccak256(abi.encode(batchDomain, itemCount, itemDigests)), with types bytes32, uint256, bytes32[]. batchDomain is keccak256 of UTF-8 kite-proof-batch-v1. Order and duplicate occurrences are retained; timestamps are local metadata, not part of the public inputs. Changing or removing a proof's optional timestamp therefore leaves both the item digests and the batch commitment unchanged, and evaluateCompression counts only zkProof bytes.

Because the fields are ABI-encoded as bytes32, bytes and uint256 values, hex digits that differ only in case encode to the same bytes and yield the same item digests and batch commitment. `evaluateCompression()` reports the same byte counts as well.

Every previous node ID and aggregate changes. Recompute identifiers from complete original proofs, version persisted metadata, and never mix these digests with the former truncated/XOR format. A digest alone cannot reconstruct a proof.

Prefer commitProofs(). foldProofs() preserves the legacy object fields, but aggregatedProof and nodeId both hold this commitment and depth is zero. evaluateCompression() reports the original byte count as unchanged, ratio one and recursion depth zero. Both evaluateCompression() and foldProofs() validate every proof through the same schema and epoch bounds as commitProofs(), rejecting malformed entries instead of counting or folding them. Real recursive proving requires a circuit, proving/verifying keys and an independently verified prover/verifier integration.

## Cross-language test vector

The [v1 JSON fixture](batch-commitment-v1.json) gives the full ordered proof
inputs, expected item digests and final batch commitment. Parse the decimal
epoch strings directly as unsigned integers and decode the hex fields to
bytes. The first and last proofs are identical. Their 33-byte proof field
crosses an ABI word boundary, and their epoch exceeds the JavaScript safe
integer range. Compare each item digest before checking the batch commitment.

Run `npm run test:contracts` to cross-check this fixture with Solidity's
`abi.encode` and `keccak256` on a local EVM.

When replaying the fixture from a database, keep observation timestamps in
local metadata. Two observations of the same proof may have different
timestamps and still have exactly the same item digest. The fixture test
also replays the batch with a distinct timestamp on every observation.

## Checking a single proof

Use `computeProofItemDigest(proof)` from the package entrypoint to compare
a single proof with an entry in `proofDigests` without building a new batch.
The helper validates the input and returns the v1 item digest. Checking batch
membership still requires an independently trusted batch commitment and the
ordered digest list.

Call `computeBatchCommitment(proofDigests)` to hash a stored list and
compare the result with the trusted commitment. Preserve the original order
and duplicates. The function requires at least one 32-byte digest.

## Checking a saved receipt

Run `npm run build && node examples/check-batch-receipt.cjs` to check a sample
receipt against a fixed v1 commitment. The example restores a decimal epoch
from its saved string with `BigInt`, checks the whole ordered list against the
trusted commitment, and compares the supplied proof with the digest at the
claimed index. It also exercises a wrong index and a reordered list. This
check establishes inclusion of the supplied bytes. Verifying the underlying
proof requires the corresponding verifier.

To check a receipt saved by another application, run
`node examples/check-batch-receipt.cjs receipt.json "$TRUSTED_BATCH_COMMITMENT"`.
Supply the trusted commitment from an independent source. The JSON object
contains a zero-based integer `index`, the ordered `proofDigests` array and
the `proof` object shown in the example. Encode `proof.computationEpoch` as
a decimal string so epochs above JavaScript's safe integer range survive
serialization. The command exits with status 1 if the receipt fails validation.

Common failures to expect: a malformed proof (missing field, wrong byte
length, out-of-range epoch), a digest that does not match the trusted
commitment, a reordered or truncated `proofDigests` list, and an `index`
pointing at a different proof than the one supplied.
