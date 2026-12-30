#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/compare-batch-policies.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, runs the same sample proof batch through the four',
  'strictEpochOrdering/stopOnFirstRejection policy combinations.',
  'With a JSON file, expects an array of serialized execution proofs whose',
  'computationEpoch values are canonical positive decimal strings.',
  'Prints each policy summary as JSON.',
].join('\n');

const agentA = '0x' + 'aa'.repeat(32);
const agentB = '0x' + 'bb'.repeat(32);

const SAMPLE_PROOFS = [
  {
    agentId: agentA,
    stateHash: '0x' + '11'.repeat(32),
    computationEpoch: '2',
    x402ReceiptHash: '0x' + '22'.repeat(32),
    zkProof: '0x1234',
  },
  {
    agentId: agentB,
    stateHash: '0x' + '11'.repeat(32),
    computationEpoch: '1',
    x402ReceiptHash: '0x' + '22'.repeat(32),
    zkProof: '0x1234',
  },
  {
    agentId: agentA,
    stateHash: '0x' + '11'.repeat(32),
    computationEpoch: '1',
    x402ReceiptHash: '0x' + '22'.repeat(32),
    zkProof: '0x1234',
  },
  {
    agentId: agentB,
    stateHash: '0x' + '11'.repeat(32),
    computationEpoch: '2',
    x402ReceiptHash: '0x' + '22'.repeat(32),
    zkProof: '0x1234',
  },
];

const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

function parseProofs(input, schema) {
  if (!Array.isArray(input)) {
    throw new TypeError('proofs JSON must be an array of serialized proofs');
  }
  return input.map((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new TypeError(`proofs[${index}] must be an object`);
    }
    const { computationEpoch } = raw;
    if (typeof computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(computationEpoch)) {
      throw new Error(`proofs[${index}].computationEpoch must be a canonical positive decimal string`);
    }
    return schema.parse({
      ...raw,
      computationEpoch: BigInt(computationEpoch),
    });
  });
}

const POLICIES = [
  ['default', false, false],
  ['strictEpochOrdering', true, false],
  ['stopOnFirstRejection', false, true],
  ['strictAndStop', true, true],
];

function serializeSummary(summary) {
  return {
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
      Object.entries(summary.perAgentLastAcceptedEpoch).map(([agentId, epoch]) => [
        agentId,
        epoch.toString(10),
      ])
    ),
  };
}

async function compareBatchPolicies(proofs, api) {
  const policies = {};
  for (const [name, strictEpochOrdering, stopOnFirstRejection] of POLICIES) {
    // Each policy starts from a fresh relay so only the policy changes.
    const relay = new api.KiteZKAttestationRelay(api.KITE_TESTNET_CONFIG, () => true);
    const summary = await new api.BatchAttestationPipeline(relay).processBatch({
      proofs,
      strictEpochOrdering,
      stopOnFirstRejection,
    });
    policies[name] = serializeSummary(summary);
  }
  return { proofCount: proofs.length, policies };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.length > 1 || args[0]?.startsWith('-') || args[0] === '') {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  const api = require('../dist/index.js');
  let rawProofs = SAMPLE_PROOFS;
  if (args.length === 1) {
    try {
      rawProofs = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proofs: ${error.message}`);
      process.exitCode = 2;
      return;
    }
  }

  try {
    const proofs = parseProofs(rawProofs, api.AgentExecutionProofSchema);
    const report = await compareBatchPolicies(proofs, api);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(`Batch policy comparison failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { compareBatchPolicies, parseProofs };
