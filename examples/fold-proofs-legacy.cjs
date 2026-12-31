#!/usr/bin/env node
/**
 * Demonstrates the deprecated SnarkRecursionOptimizer.foldProofs() result shape
 * and shows that its legacy fields hold the same v1 batch commitment as
 * commitProofs(). Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/fold-proofs-legacy.cjs [proofs.json | -h | --help]
 */
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/fold-proofs-legacy.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, folds two sample proofs and prints the legacy node shape.',
  'With a JSON file, expects a non-empty array of serialized execution proofs',
  'whose computationEpoch values are canonical positive decimal strings.',
  'foldProofs() only returns a hash commitment; it performs no recursive proving.',
].join('\n');

const SAMPLE_PROOFS = [
  {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  },
  {
    agentId: '0x' + '44'.repeat(32),
    stateHash: '0x' + '55'.repeat(32),
    computationEpoch: '42',
    x402ReceiptHash: '0x' + '66'.repeat(32),
    zkProof: '0x' + 'ef'.repeat(33),
  },
];

const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

function parseProofs(input, AgentExecutionProofSchema) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new TypeError('proofs JSON must be a non-empty array of serialized proofs');
  }
  return input.map((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new TypeError(`proofs[${index}] must be an object`);
    }
    if (typeof raw.computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(raw.computationEpoch)) {
      throw new Error(`proofs[${index}].computationEpoch must be a canonical positive decimal string`);
    }
    return AgentExecutionProofSchema.parse({
      ...raw,
      computationEpoch: BigInt(raw.computationEpoch),
    });
  });
}

function buildLegacyFoldReport(proofs) {
  const { SnarkRecursionOptimizer } = require('../dist/index.js');
  const optimizer = new SnarkRecursionOptimizer();
  const legacyNode = optimizer.foldProofs(proofs);
  const committed = optimizer.commitProofs(proofs);
  return {
    proofCount: proofs.length,
    legacyNode: {
      nodeId: legacyNode.nodeId,
      depth: legacyNode.depth,
      aggregatedProof: legacyNode.aggregatedProof,
      subProofDigests: legacyNode.subProofDigests,
    },
    commitment: committed,
    legacyMatchesCommitment:
      legacyNode.nodeId === committed.commitment &&
      legacyNode.aggregatedProof === committed.commitment &&
      legacyNode.depth === 0 &&
      JSON.stringify(legacyNode.subProofDigests) === JSON.stringify(committed.proofDigests),
  };
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (argv.length > 1 || argv[0] === '' || argv[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  const { AgentExecutionProofSchema } = require('../dist/index.js');
  let input = SAMPLE_PROOFS;
  if (argv.length === 1) {
    try {
      input = JSON.parse(readFileSync(argv[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proofs: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 2;
      return;
    }
  }

  try {
    const proofs = parseProofs(input, AgentExecutionProofSchema);
    console.log(JSON.stringify(buildLegacyFoldReport(proofs), null, 2));
  } catch (error) {
    console.error(`Legacy fold failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = { buildLegacyFoldReport, parseProofs };
