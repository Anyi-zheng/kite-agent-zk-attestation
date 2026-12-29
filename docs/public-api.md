# Public package entrypoint

Import the local helpers from the package root rather than deep source paths.
The root entrypoint (`src/index.ts`) exports:

- `KiteZKAttestationRelay` and `KiteNetworkConfig` network presets
  `KITE_TESTNET_CONFIG` and `KITE_MAINNET_CONFIG` (both frozen)
- `AgentExecutionProofSchema`
- `AgentStateTree`, `verifyInclusionPath` and `verifyInclusionPathAtIndex`
- `BatchAttestationPipeline` and `SnarkRecursionOptimizer`
- `AttestationPrunerDaemon`
- `executeWithJitterRetry`
- `serializeAgentExecutionProof` and `deserializeAgentExecutionProof`
- `computeProofItemDigest` and `computeBatchCommitment`

The proof JSON codec preserves `uint256` epochs as canonical decimal strings,
and the ordered batch commitment helpers share the documented v1 digest
domains. `test/public-entrypoint-exports.test.ts` locks this runtime export
surface through the root entrypoint.
