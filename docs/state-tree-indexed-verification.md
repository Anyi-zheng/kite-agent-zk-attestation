# Indexed state-tree verification

`verifyInclusionPathAtIndex(action, steps, root, index, leafCount)` verifies an
external inclusion disclosure against a trusted Kite state root while also
binding the action to its expected zero-based position and the trusted leaf
count. `leafCount` must be a positive safe integer (at most
`Number.MAX_SAFE_INTEGER`), and `index` must be a safe integer in the range
`0 <= index < leafCount`.

Promoted nodes consume no sibling step, and the disclosed path must contain
exactly the sibling steps required for that index and count. Because the helper
only hashes the supplied 32-byte sibling digests, a disclosure for a tree too
large to materialize locally can still be verified when its root and leaf count
come from an independently trusted record. See
[state-tree-format.md](state-tree-format.md) for the leaf, node, and path
encoding.
