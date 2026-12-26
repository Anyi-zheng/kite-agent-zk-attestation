#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/compute-batch-commitment.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, computes the ordered v1 commitment for a sample proof pair.',
  'With a JSON file, expects an array of serialized execution proofs whose',
  'computationEpoch values are canonical positive decimal strings, then prints',
  'their item digests and the ordered batch commitment as JSON.',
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
    computationEpoch: '9007199254740994',
    x402ReceiptHash: '0x' + '66'.repeat(32),
    zkProof: '0xabce',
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

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AgentExecutionProofSchema, SnarkRecursionOptimizer } = require('../dist/index.js');
  try {
    const input = args.length === 0
      ? SAMPLE_PROOFS
      : JSON.parse(readFileSync(args[0], 'utf8'));
    const proofs = parseProofs(input, AgentExecutionProofSchema);
    const result = new SnarkRecursionOptimizer(proofs.length).commitProofs(proofs);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(`Batch commitment failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
