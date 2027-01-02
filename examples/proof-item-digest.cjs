#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/proof-item-digest.cjs [proof.json | -h | --help]',
  '',
  'Without arguments, prints the v1 item digest and single-item batch commitment',
  'for a sample proof. With a JSON file, parses computationEpoch from a positive',
  'decimal string into a bigint before printing the same values.',
].join('\n');

function restoreProof(proof) {
  if (proof === null || typeof proof !== 'object' || Array.isArray(proof)) {
    throw new Error('proof must be a JSON object');
  }
  if (typeof proof.computationEpoch !== 'string' || !/^[1-9][0-9]*$/.test(proof.computationEpoch)) {
    throw new Error('computationEpoch must be a positive decimal string');
  }
  return { ...proof, computationEpoch: BigInt(proof.computationEpoch) };
}

function printDigests(proof) {
  const { SnarkRecursionOptimizer } = require('../dist/index.js');
  const { commitment, proofDigests } = new SnarkRecursionOptimizer().commitProofs([proof]);
  console.log(`Item digest: ${proofDigests[0]}`);
  console.log(`Single-item batch commitment: ${commitment}`);
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 0) {
  printDigests({
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: 42n,
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  });
} else {
  try {
    printDigests(restoreProof(JSON.parse(readFileSync(args[0], 'utf8'))));
  } catch (error) {
    console.error(`Unable to compute proof item digest: ${error.message}`);
    process.exitCode = 1;
  }
}
