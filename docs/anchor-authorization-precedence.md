# Anchor authorization precedence

`anchorAttestation` checks inputs in a fixed order so an unauthorized caller
cannot reach verifier code or learn the current epoch through a stale-epoch
revert:

1. Non-zero `agentId` (`EmptyAgentId`).
2. Non-zero `stateHash` (`EmptyStateHash`).
3. Submission authorization (`Unauthorized`): the registered agent operator
   when one is set, otherwise the owner.
4. Strictly increasing epoch (`StaleComputationEpoch`).
5. Duplicate digest, verifier code presence, and proof verification.

An unauthorized caller therefore receives `Unauthorized` even when it also
submits a stale epoch or when the configured verifier would revert. Neither
rejected path calls `verifyProof`, writes a record, advances
`agentLatestEpoch`, or emits `AttestationAnchored`.

`test-contracts/authorization-precedence.evm.mjs` locks this ordering on a
private in-process EVM: zero sentinels are rejected before authorization, the
registered operator passes authorization and reaches the verifier, and both an
outsider and the previous owner are rejected with `Unauthorized` for stale and
fresh epochs alike.
