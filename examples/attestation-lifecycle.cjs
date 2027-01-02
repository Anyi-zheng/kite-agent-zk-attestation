#!/usr/bin/env node
const assert = require('node:assert/strict');

const usage = [
  'Usage: node examples/attestation-lifecycle.cjs [--json | -h | --help]',
  '',
  'Runs a local end-to-end attestation flow without network or chain calls:',
  'state-tree disclosure -> relay batch verification -> batch commitment -> archive pruning.',
  'With --json, prints the summary as JSON with epochs encoded as decimal strings.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.some((arg) => arg !== '--json')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length > 1) {
  console.error(usage);
  process.exitCode = 2;
} else {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

async function main() {
  const {
    AgentStateTree,
    AttestationPrunerDaemon,
    BatchAttestationPipeline,
    KiteZKAttestationRelay,
    SnarkRecursionOptimizer,
    verifyInclusionPath,
  } = require('../dist/index.js');

  const hex = (byte) => `0x${byte.repeat(32)}`;
  const actions = ['11', '22', '33'].map(hex);
  const tree = new AgentStateTree(actions);
  const root = tree.getRoot();
  const verifiedActions = actions.filter((action, index) =>
    verifyInclusionPath(action, tree.getInclusionPath(index), root)
  ).length;
  const tamperedRejected = !verifyInclusionPath(hex('44'), tree.getInclusionPath(0), root);
  assert.equal(verifiedActions, actions.length);
  assert.equal(tamperedRejected, true);

  // In production this callback would call an audited verifier. The example
  // checks that the relay forwards the proof fields and public inputs unchanged.
  const boundVerifier = (proof, inputs) =>
    proof.agentId.toLowerCase() === inputs[0].toLowerCase() &&
    proof.stateHash.toLowerCase() === inputs[1].toLowerCase() &&
    BigInt(inputs[2]) === proof.computationEpoch &&
    proof.x402ReceiptHash.toLowerCase() === inputs[3].toLowerCase();

  const agentA = hex('aa');
  const agentB = hex('bb');
  const proofA1 = {
    agentId: agentA,
    stateHash: root,
    computationEpoch: 1n,
    x402ReceiptHash: hex('c1'),
    zkProof: '0xabcd',
  };
  const proofA2 = {
    agentId: agentA,
    stateHash: root,
    computationEpoch: 2n,
    x402ReceiptHash: hex('c2'),
    zkProof: '0xbeef',
  };
  const duplicateA2 = {
    agentId: agentA,
    stateHash: root,
    computationEpoch: 2n,
    x402ReceiptHash: hex('c3'),
    zkProof: '0xcafe',
  };
  const proofB1 = {
    agentId: agentB,
    stateHash: root,
    computationEpoch: 1n,
    x402ReceiptHash: hex('c4'),
    zkProof: '0x1234',
  };
  const malformedProof = {
    agentId: agentB,
    stateHash: root,
    computationEpoch: 3n,
    zkProof: '0xabcd',
  };

  const relay = new KiteZKAttestationRelay(undefined, boundVerifier);
  const pipeline = new BatchAttestationPipeline(relay);
  const batch = await pipeline.processBatch({
    proofs: [proofA1, proofA2, duplicateA2, proofB1, malformedProof],
    strictEpochOrdering: true,
    stopOnFirstRejection: false,
  });
  assert.equal(batch.totalProcessed, 5);
  assert.equal(batch.acceptedCount, 3);
  assert.equal(batch.rejectedCount, 2);

  const optimizer = new SnarkRecursionOptimizer();
  const commitment = optimizer.commitProofs([proofA1, proofA2, proofB1]);

  const archive = new AttestationPrunerDaemon(60_000);
  const now = Date.now();
  archive.recordAttestation({
    agentId: agentA,
    epoch: 1n,
    anchoredTimestamp: now,
    attestationDigest: batch.anchoredDigests[0],
  });
  archive.recordAttestation({
    agentId: agentA,
    epoch: 2n,
    anchoredTimestamp: now,
    attestationDigest: batch.anchoredDigests[1],
  });
  archive.recordAttestation({
    agentId: agentB,
    epoch: 1n,
    anchoredTimestamp: now,
    attestationDigest: batch.anchoredDigests[2],
  });
  archive.recordAttestation({
    agentId: agentB,
    epoch: 2n,
    anchoredTimestamp: now - 120_000,
    attestationDigest: hex('ff'),
  });
  const preview = archive.previewPrune();
  const pruned = archive.prune();
  assert.deepEqual(
    {
      scannedCount: preview.scannedCount,
      prunedCount: preview.prunedCount,
      retainedCount: preview.retainedCount,
    },
    { scannedCount: 4, prunedCount: 1, retainedCount: 3 }
  );
  assert.equal(pruned.prunedCount, 1);
  assert.equal(archive.getRecordCount(), 3);

  const summary = {
    stateRoot: root,
    verifiedActions,
    tamperedRejected,
    batch: {
      totalProcessed: batch.totalProcessed,
      acceptedCount: batch.acceptedCount,
      rejectedCount: batch.rejectedCount,
      rejectionReasons: batch.rejections.map((rejection) => rejection.reason),
      perAgentLastAcceptedEpoch: Object.fromEntries(
        Object.entries(batch.perAgentLastAcceptedEpoch).map(([agentId, epoch]) => [
          agentId,
          epoch.toString(),
        ])
      ),
    },
    batchCommitment: commitment.commitment,
    proofDigests: commitment.proofDigests,
    pruner: {
      preview: {
        scannedCount: preview.scannedCount,
        prunedCount: preview.prunedCount,
        retainedCount: preview.retainedCount,
        prunedEpochs: preview.prunedEpochs.map(({ agentId, epoch }) => ({
          agentId,
          epoch: epoch.toString(),
        })),
      },
      prunedCount: pruned.prunedCount,
      remainingRecords: archive.getRecordCount(),
    },
  };

  if (args[0] === '--json') {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`State root: ${summary.stateRoot}`);
    console.log(`Verified ${summary.verifiedActions} inclusion paths`);
    console.log('Tampered action rejected');
    console.log(
      `Batch processed ${summary.batch.totalProcessed} proofs: ` +
        `${summary.batch.acceptedCount} accepted, ${summary.batch.rejectedCount} rejected`
    );
    for (const reason of summary.batch.rejectionReasons) console.log(`Rejected: ${reason}`);
    console.log(`Batch commitment: ${summary.batchCommitment}`);
    console.log(
      `Pruned ${summary.pruner.prunedCount} of ${summary.pruner.preview.scannedCount} archived records; ` +
        `${summary.pruner.remainingRecords} remain`
    );
  }
}
