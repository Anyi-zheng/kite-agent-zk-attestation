#!/usr/bin/env node
/**
 * Runs the local state-tree -> relay -> batch pipeline flow without RPC calls.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/run-batch-pipeline.cjs
 */
const {
  AgentStateTree,
  BatchAttestationPipeline,
  KITE_TESTNET_CONFIG,
  KiteZKAttestationRelay,
  SnarkRecursionOptimizer,
  verifyInclusionPath,
} = require('../dist/index.js');

const action = (byte) => '0x' + byte.repeat(32);

async function runDemo() {
  const actions = ['11', '22', '33'].map(action);
  const tree = new AgentStateTree(actions);
  const stateHash = tree.getRoot();
  const agentId = action('aa');
  const proofFor = (computationEpoch) => ({
    agentId,
    stateHash,
    computationEpoch,
    x402ReceiptHash: action('bb'),
    zkProof: '0x1234567890abcdef',
  });

  // The verifier is a local fixture that binds the proof to all four public inputs.
  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof, inputs) =>
    inputs[0] === proof.agentId &&
    inputs[1] === proof.stateHash &&
    inputs[2] === '0x' + proof.computationEpoch.toString(16).padStart(64, '0') &&
    inputs[3] === proof.x402ReceiptHash
  );
  const pipeline = new BatchAttestationPipeline(relay);
  const proofs = [proofFor(1n), proofFor(1n), proofFor(2n)];
  const summary = await pipeline.processBatch({ proofs, strictEpochOrdering: true });
  const optimizer = new SnarkRecursionOptimizer();
  const commitment = optimizer.commitProofs(proofs);
  const included = actions.map((leaf, index) =>
    verifyInclusionPath(leaf, tree.getInclusionPath(index), stateHash)
  );

  return {
    stateRoot: stateHash,
    inclusions: {
      verified: included.filter(Boolean).length,
      total: actions.length,
      tamperedRejected: !verifyInclusionPath(action('44'), tree.getInclusionPath(0), stateHash),
    },
    batch: {
      totalProcessed: summary.totalProcessed,
      acceptedCount: summary.acceptedCount,
      rejectedCount: summary.rejectedCount,
      anchoredDigests: summary.anchoredDigests,
      rejections: summary.rejections.map(({ agentId, epoch, reason }) => ({
        agentId,
        epoch: epoch.toString(10),
        reason,
      })),
      perAgentLastAcceptedEpoch: Object.fromEntries(
        Object.entries(summary.perAgentLastAcceptedEpoch).map(([key, epoch]) => [key, epoch.toString(10)])
      ),
      commitment: commitment.commitment,
      proofDigestCount: commitment.proofDigests.length,
    },
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log('Usage: node examples/run-batch-pipeline.cjs');
  } else if (args.length > 0) {
    console.error('Usage: node examples/run-batch-pipeline.cjs');
    process.exitCode = 2;
  } else {
    runDemo()
      .then((report) => console.log(JSON.stringify(report, null, 2)))
      .catch((error) => {
        console.error(`Example failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
  }
}

module.exports = { runDemo };
