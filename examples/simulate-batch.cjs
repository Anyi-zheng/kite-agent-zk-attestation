const { writeFileSync } = require('node:fs');

const usage = 'Usage: node examples/simulate-batch.cjs [output-path | -h | --help]';
const [outputPath, ...extra] = process.argv.slice(2);
if (!extra.length && (outputPath === '-h' || outputPath === '--help')) {
  console.log(usage);
} else if (extra.length || outputPath === '' || outputPath?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { BatchAttestationPipeline, KiteZKAttestationRelay } = require('../dist/index.js');

  // Deterministic stand-in proofs: agent A attests epochs 10, 12, then a replayed
  // epoch 11; agent B attests epoch 5; one entry is schema-malformed.
  const agentA = '0x' + 'aa'.repeat(32);
  const agentB = '0x' + 'bb'.repeat(32);
  const field = (byte) => '0x' + byte.repeat(32);
  const proof = (agentId, epoch, tag) => ({
    agentId,
    stateHash: field('11'),
    computationEpoch: epoch,
    x402ReceiptHash: field('22'),
    zkProof: '0x' + tag.repeat(8),
  });
  const batch = [
    proof(agentA, 10n, '01'),
    proof(agentB, 5n, '02'),
    proof(agentA, 12n, '03'),
    // Replay: epoch 11 arrives after epoch 12 was accepted for agent A.
    proof(agentA, 11n, '04'),
    // Malformed entry: skipped by in-batch ordering checks, rejected by the relay schema.
    { agentId: agentA, computationEpoch: 13n },
  ];

  // Each simulation uses a fresh relay so the monotonic epoch cache starts empty.
  const bestEffort = new BatchAttestationPipeline(new KiteZKAttestationRelay(undefined, () => true));
  const strict = new BatchAttestationPipeline(new KiteZKAttestationRelay(undefined, () => true));

  const report = {
    note: 'Local simulation only: the stand-in verifier accepts every schema-valid proof, so rejections below come from epoch monotonicity checks, not cryptography.',
    batchSize: batch.length,
    bestEffort: null,
    strictOrdering: null,
  };
  const run = (pipeline, request) =>
    pipeline.processBatch(request).then((summary) => JSON.parse(
      JSON.stringify(summary, (_, value) => (typeof value === 'bigint' ? value.toString() : value))
    ));
  Promise.all([
    run(bestEffort, { proofs: batch }),
    run(strict, { proofs: batch, strictEpochOrdering: true, stopOnFirstRejection: true }),
  ]).then(([bestEffortSummary, strictSummary]) => {
    report.bestEffort = bestEffortSummary;
    report.strictOrdering = strictSummary;
    const json = JSON.stringify(report, null, 2);
    if (outputPath === undefined) console.log(json);
    else writeFileSync(outputPath, json + '\n', 'utf8');
  }).catch((error) => {
    console.error(`simulation failed: ${error.message}`);
    process.exitCode = 1;
  });
}
