# Contract interface

`contracts/KiteAgentZKAttestation.sol` is the on-chain registry. This page lists
its public surface, the order of checks in `anchorAttestation`, and the exact
errors and events an integrator can observe. See
[verifier-configuration.md](verifier-configuration.md) for verifier rotation and
[state-tree-format.md](state-tree-format.md) for the off-chain state commitment.

## Deployment

```solidity
constructor(address _verifier)
```

- Reverts with `InvalidVerifier(address)` when `_verifier` has no code, which
  covers both `address(0)` and an EOA.
- Sets `owner = msg.sender`, `verifier = _verifier`, and `chainId = block.chainid`.
- Emits `OwnershipTransferred(address(0), msg.sender)` and
  `VerifierUpdated(address(0), _verifier)` so indexers can rebuild the initial
  configuration from logs alone.

## Anchoring an attestation

```solidity
function anchorAttestation(
    bytes32 agentId,
    bytes32 stateHash,
    uint256 computationEpoch,
    bytes32 x402ReceiptHash,
    bytes calldata zkProof
) external returns (bytes32 attestationHash);
```

Checks run in this order:

1. `agentId != bytes32(0)`, otherwise `EmptyAgentId()`.
2. `stateHash != bytes32(0)`, otherwise `EmptyStateHash()`.
3. Submission is authorized: `attestor = agentOperator[agentId]`. When no
   operator is registered (`address(0)`), the caller must be the owner and the
   owner becomes the `attestor`; otherwise the caller must equal the registered
   operator. Any other caller reverts with `Unauthorized()`.
4. `computationEpoch > agentLatestEpoch[agentId]`, otherwise
   `StaleComputationEpoch(provided, current)`. A rollback and an exact replay
   both fail here.
5. No record already exists for the computed digest, otherwise
   `AttestationAlreadyExists(digest)`. The strict epoch guard above makes this
   unreachable for a repeated input.
6. The current verifier still has code, otherwise `InvalidVerifier(address)`.
7. `verifier.verifyProof(zkProof, [agentId, stateHash, computationEpoch, x402ReceiptHash])`
   returns `true`, otherwise `InvalidProof()`.

On success the registry stores

```solidity
AttestationRecord({
    agentId,
    stateHash,
    computationEpoch,
    timestamp: block.timestamp,
    attestor: attestor,
    x402ReceiptHash
})
```

under the returned digest, sets `agentLatestEpoch[agentId] = computationEpoch`,
and emits `AttestationAnchored`. `attestor` is the authorized submitter: the
registered operator, or the owner when the agent has no operator. A rejected
call writes nothing and does not consume the epoch, so the same epoch can be
retried after the verifier accepts.

## Digest

```solidity
function computeAttestationDigest(
    bytes32 agentId,
    bytes32 stateHash,
    uint256 epoch,
    bytes32 receiptHash
) public pure returns (bytes32);

function keppetAttestationDigest(
    bytes32 agentId,
    bytes32 stateHash,
    uint256 epoch,
    bytes32 receiptHash
) public pure returns (bytes32);
```

Both functions return
`keccak256(abi.encodePacked(agentId, stateHash, epoch, receiptHash))`.
All four fields are fixed-width, so the packed encoding is unambiguous. The
TypeScript relay's `computeAttestationDigest` uses the same encoding.
`keppetAttestationDigest` is the historical misspelled name, kept as an alias
for ABI compatibility.

## Ownership

```solidity
function transferOwnership(address newOwner) external; // onlyOwner
function acceptOwnership() external;                  // only pendingOwner
```

- `transferOwnership` sets `pendingOwner` and emits
  `OwnershipTransferStarted(owner, newOwner)`. Passing `address(0)` cancels a
  pending transfer.
- `acceptOwnership` clears `pendingOwner` and emits
  `OwnershipTransferred(previousOwner, newOwner)`.
- Until `acceptOwnership` is called, the previous owner keeps all owner rights.

## Agent operators

```solidity
function setAgentOperator(bytes32 agentId, address operator) external; // onlyOwner
```

- Only the owner may register, replace, or clear an agent's operator.
- `agentOperator[agentId]` is the address allowed to submit that agent's
  attestations. Passing `address(0)` clears the registration and returns the
  agent to owner-only submission.
- Emits `AgentOperatorUpdated(agentId, previousOperator, operator)` on every
  change, including replacement and clearing.
- When an operator is set, neither the owner nor any other account can anchor
  for that agent; when unset, only the owner can. This prevents a copied proof
  from being submitted by an arbitrary observer and changes the recorded
  `attestor` to the operator.

## Verifier updates

```solidity
function setVerifier(address _newVerifier) external; // onlyOwner
```

- Rejects a verifier with no code via `InvalidVerifier(address)`.
- Emits `VerifierUpdated(oldVerifier, newVerifier)` before storing the new
  address. Proofs already anchored stay recorded; later anchors use only the new
  verifier.

## Read-only state

| Member | Meaning |
| --- | --- |
| `owner()` | Current owner. |
| `pendingOwner()` | Address that may call `acceptOwnership`, or zero. |
| `verifier()` | Verifier used by the next anchor. |
| `chainId()` | `block.chainid` captured at deployment. |
| `attestations(bytes32 digest)` | Stored `AttestationRecord`, or zero fields when absent. |
| `agentLatestEpoch(bytes32 agentId)` | Highest anchored epoch for the agent. |
| `agentOperator(bytes32 agentId)` | Registered operator allowed to anchor for the agent, or zero. |

## Errors

| Error | Cause |
| --- | --- |
| `EmptyAgentId()` | `agentId == bytes32(0)`. |
| `EmptyStateHash()` | `stateHash == bytes32(0)`. |
| `StaleComputationEpoch(uint256 provided, uint256 current)` | Epoch is not strictly greater than the stored one. |
| `AttestationAlreadyExists(bytes32 digest)` | A record already exists for the digest. |
| `InvalidVerifier(address verifierAddress)` | Target verifier has no code. |
| `InvalidProof()` | The verifier returned `false`. |
| `Unauthorized()` | Caller is not the owner, the pending owner, or the agent's registered operator as required by the operation. |

## Events

| Event | Emitted when |
| --- | --- |
| `AttestationAnchored(bytes32 indexed attestationHash, bytes32 indexed agentId, bytes32 stateHash, uint256 computationEpoch, address indexed attestor, bytes32 x402ReceiptHash)` | An attestation is stored. |
| `VerifierUpdated(address indexed oldVerifier, address indexed newVerifier)` | At deployment and on every successful `setVerifier`. |
| `OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner)` | `transferOwnership` is called, including cancellation with zero. |
| `OwnershipTransferred(address indexed previousOwner, address indexed newOwner)` | At deployment and when `acceptOwnership` completes. |
| `AgentOperatorUpdated(bytes32 indexed agentId, address indexed previousOperator, address indexed newOperator)` | `setAgentOperator` registers, replaces, or clears an operator. |
