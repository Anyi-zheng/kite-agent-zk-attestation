# Attestation event log layout

A successful `anchorAttestation` call emits one `AttestationAnchored` log.
The event has three indexed parameters and three non-indexed parameters, so
indexers can filter logs by digest, agent, or attestor without decoding the
data payload:

```solidity
event AttestationAnchored(
    bytes32 indexed attestationHash,
    bytes32 indexed agentId,
    bytes32 stateHash,
    uint256 computationEpoch,
    address indexed attestor,
    bytes32 x402ReceiptHash
);
```

The raw log fields are:

- `topics[0]` is `keccak256("AttestationAnchored(bytes32,bytes32,bytes32,uint256,address,bytes32)")`.
- `topics[1]` is the indexed `attestationHash`, the packed digest
  `keccak256(abi.encodePacked(agentId, stateHash, computationEpoch, x402ReceiptHash))`.
- `topics[2]` is the indexed `agentId`.
- `topics[3]` is the indexed `attestor` address, left-padded to 32 bytes.
- `data` is exactly the ABI encoding of `(stateHash, computationEpoch, x402ReceiptHash)`
  in that order, 96 bytes total.

Indexers that pin the current ABI can rely on this layout for log filters;
changing the `indexed` modifiers or declaration order is an ABI break.
`test-contracts/event-topics.evm.mjs` locks the raw topic and data layout on a
local EVM.
