# State tree disclosure isolation

`AgentStateTree.getInclusionPath(index)` returns a fresh array of fresh
`MerkleStep` objects on every call. The tree may cache internal Merkle levels
to make repeated path lookups cheap, but it never exposes those cached arrays or
objects to callers.

Mutating a returned path — reordering or clearing the array, appending extra
steps, or overwriting a step's `hash` or `position` — therefore does not change:

- the tree's committed leaves or root,
- paths returned by later `getInclusionPath` calls, or
- roots and paths computed after a subsequent `insertActionLeaf` call.

Callers that need to keep a disclosure alongside later tree mutations can copy
or freeze the returned path without notifying the tree. See
[state-tree-format.md](state-tree-format.md) for the Merkle path encoding.
