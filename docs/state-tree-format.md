# State tree format

The old demo fold discarded the left input of each pair. Its roots do not
commit all actions and must not be used as integrity evidence.

The corrected format accepts 32-byte action digests supplied as hex strings.
The constructor and `insertActionLeaf` reject non-string runtime values,
including null, undefined, numbers, booleans, arrays and objects, with an
`Error` instead of coercing them. Leaves are
`keccak256(0x00 || digest)` and internal nodes are
`keccak256(0x01 || left || right)`. Order is significant. An unpaired node
is promoted unchanged; an empty tree retains the all-zero sentinel, which is
not a membership commitment and never verifies an inclusion path.
Malformed action digests are rejected before insertion and leave leaves,
root, and previously returned paths unchanged.

All nonempty roots change, including single-leaf trees. Rebuild trees from
their original ordered action digests and version any stored root metadata.
Do not compare a legacy root with a corrected root or claim old attestations
were retroactively verified. This changes the state commitment only; it does
not introduce a ZK circuit or verify on-chain attestations.

## Choosing a verifier

Use `verifyInclusionPath` to check whether an action occurs anywhere in
the tree. When the order of actions matters, obtain both the root and the
leaf count from a trusted record of the same snapshot. Pass the expected
zero-based index along with the existing sibling steps.

```ts
const matches = verifyInclusionPathAtIndex(
  actionDigest, siblingSteps, trustedStateRoot, expectedIndex, trustedLeafCount
);
```

The indexed check requires a positive safe integer count and a safe integer
index in range. It checks the side of each sibling and rejects missing or
extra steps. In a five-action tree, index 4 advances twice without a sibling
and then needs one left sibling. Index 2 of a three-action tree also needs
just one left sibling. The path alone cannot tell the reader which count
to trust.

## Disclosing a single action

Use `tree.getLeaf(index)` to read one original action digest in O(1) time
without copying the leaves array. Pass the same zero-based index to
`tree.getInclusionPath(index)` and send the digest and sibling steps to the reader.
Start with the tagged leaf hash described above. For each step, use its
position to place the sibling on the indicated side of the running hash,
then apply the tagged internal hash. Compare the final hash to the trusted
state root in the Kite attestation. Promoted nodes have no step. A
single-action tree has an empty path. Invalid indices throw RangeError.
Generate a fresh path after appending actions to match the new root; a path
captured before an append only verifies against the earlier root.
The first root or path query on a nonempty tree builds and retains O(n)
hashes. Subsequent appends update the right edge in O(log n) time.
Reading the cached root takes O(1) time and generating a path takes O(log n).

For example, with three leaves A, B and C, let `HA = keccak256(0x00 || A)`,
`HB = keccak256(0x00 || B)`, `HC = keccak256(0x00 || C)` and
`HAB = keccak256(0x01 || HA || HB)`. The root is
`keccak256(0x01 || HAB || HC)`. The three returned paths are:
- A: `[right HB, right HC]`
- B: `[left HA, right HC]`
- C: `[left HAB]` (C is promoted at the leaf level, so it has no step there)

The reader can call the exported helper directly:

```ts
const included = verifyInclusionPath(actionDigest, siblingSteps, trustedStateRoot);
```

Obtain the root independently from the attestation being checked. The
function checks membership of the action digest and returns false on a
mismatch or any malformed leaf, root, path, or step. A path with more than
256 steps is rejected before hashing because a tree rooted in a bytes32
digest cannot be deeper than that. It does not mutate the supplied path, so
callers may reuse or freeze disclosure arrays. The function does not
establish an action index, tree size, or correctness of the attestation's
ZK proof.

## Path completeness

The verifier expects the exact sibling sequence returned by `getInclusionPath`
for the trusted root. A path with a missing step, an extra step, or a fabricated
step for a promoted node reconstructs a different hash and returns false. The
empty path only verifies against a single-action tree's root.

## Restoring a snapshot

To rebuild an independent tree from an ordered snapshot, pass the snapshot
directly to the constructor: `const restored = new AgentStateTree(tree.getLeaves());`
Appending to either tree only changes that tree.

## Measuring repeated reads and appends

Run `npm run bench:state-tree` to compare a tree with warmed Merkle levels
against constructing a fresh tree for each operation. The script measures
32 inclusion paths and 32 successive appends with a root read after each.

For correctness rather than timing, `test/state-tree-tamper-matrix.test.ts`
checks every root, action and sibling step in trees of 1 through 17 actions:
altering an action, root or any step, or adding or removing a step must fail
verification while the untouched disclosure verifies.

It compares every path and root outside the timed sections, discards one
warm-up round and reports median workload times. Fresh-tree timings include
construction. Run both workloads on the same machine when comparing changes.

```
```
