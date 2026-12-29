# Agent operator authority and ownership

`KiteAgentZKAttestation` keeps two independent authorization roles:

- `owner` administers the registry: it can transfer ownership, update the
  verifier, register or clear `agentOperator` entries, and submit attestations
  for agents that have no registered operator.
- `agentOperator[agentId]`, when non-zero, is the only account allowed to
  submit attestations for that agent. Passing `address(0)` to
  `setAgentOperator` clears the registration and returns the agent to
  owner-only submission.

Registering an operator is not tied to the current owner. A two-step
ownership transfer changes who can administer the registry and submit for
unregistered agents, but it does not clear or modify any existing
`agentOperator` entry. Until `acceptOwnership` is called, the previous owner
keeps all owner rights. After the new owner accepts, the previous owner loses
owner-only anchoring and operator administration, while a registered agent
operator can keep anchoring that agent. The new owner can then register,
rotate, or clear operators for future submissions.

`test-contracts/ownership-operator-authority.evm.mjs` locks this split on a
private in-process EVM.
