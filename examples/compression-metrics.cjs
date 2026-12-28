#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/compression-metrics.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, reports compression metrics for two sample proofs.',
  'With a JSON file, expects an array of serialized execution proofs whose',
  'computationEpoch values are canonical positive decimal strings, then prints',
  'the byte metrics reported by SnarkRecursionOptimizer.evaluateCompression().',
  'The optimizer builds commitments only; reported compression is always zero.',
].join('\n');

const SAMPLE_PROOFS = [
  {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '42',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xdeadbeef',
  },
  {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '43',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0x' + 'ab'.repeat(33),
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

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let rawProofs = SAMPLE_PROOFS;
  if (args.length === 1) {
    try {
      rawProofs = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proofs: ${error.message}`);
      process.exitCode = 2;
      rawProofs = undefined;
    }
  }

  if (rawProofs !== undefined) {
    try {
      const { AgentExecutionProofSchema, SnarkRecursionOptimizer } = require('../dist/index.js');
      const proofs = parseProofs(rawProofs, AgentExecutionProofSchema);
      const metrics = new SnarkRecursionOptimizer().evaluateCompression(proofs);
      console.log(JSON.stringify({ proofCount: proofs.length, ...metrics }, null, 2));
    } catch (error) {
      console.error(`Compression metrics failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
