# Agent operator isolation

`KiteAgentZKAttestation` stores submitter authorization in
`agentOperator[agentId]`, so every agent has an independent operator entry.

- Registering, rotating, or clearing the operator for one `agentId` never
  changes `agentOperator` for another agent.
- A registered operator may submit attestations only for its own agent. Calling
  `anchorAttestation` for a different agent reverts with `Unauthorized()`, as
  does an unregistered outside caller.
- When no operator is registered for an agent, only the contract owner can
  anchor that agent. Clearing one agent's operator returns only that agent to
  owner-only submission; other agents keep their registered operator.
- `agentLatestEpoch` is also tracked per agent, so epoch progress for one agent
  neither advances nor blocks the first epoch of another agent.

`test-contracts/agent-operator-isolation.evm.mjs` locks these boundaries on a
private in-process EVM, including cross-agent operator rejection and
independent epoch progress.
