#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/build-batch-receipt.cjs [proofs.json [index] | -h | --help]',
  '',
  'Builds a batch receipt JSON from a JSON array of serialized execution proofs.',
  'Without arguments, uses a built-in two-proof sample and index 1.',
  'With proofs.json, defaults to index 0 unless an explicit zero-based index is given.',
  'The output contains index, proofDigests, proof and commitment.',
].join('\n');

const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

const SAMPLE_PROOFS = [
  {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + '44'.repeat(32),
    zkProof: '0xabcd',
  },
  {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '55'.repeat(32),
    computationEpoch: '9007199254740994',
    x402ReceiptHash: '0x' + '66'.repeat(32),
    zkProof: '0xabcdef',
  },
];

function parseArgs(argv) {
  if (!Array.isArray(argv)) {
    throw new TypeError('argv must be an array of strings');
  }
  if (argv.length === 0) {
    return { help: false, sample: true, index: '1' };
  }
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    return { help: true };
  }
  if (argv.length > 2) {
    throw new Error('Expected at most a proofs file and an optional index');
  }
  for (const arg of argv) {
    if (typeof arg !== 'string' || arg === '' || arg.startsWith('-')) {
      throw new Error(`Invalid argument "${String(arg)}"`);
    }
  }
  return { help: false, sample: false, file: argv[0], index: argv[1] };
}

function parseIndex(raw, proofCount, defaultIndex) {
  const text = raw === undefined ? String(defaultIndex) : raw;
  if (!/^\d+$/.test(text)) {
    throw new Error('index must be a non-negative integer');
  }
  const index = Number(text);
  if (!Number.isSafeInteger(index) || index < 0 || index >= proofCount) {
    throw new RangeError(`index ${text} is outside the proof array (length ${proofCount})`);
  }
  return index;
}

function parseSerializedProofs(input, AgentExecutionProofSchema) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new TypeError('proofs JSON must be a non-empty array of serialized proofs');
  }
  const parsedProofs = [];
  const serializedProofs = [];
  for (let i = 0; i < input.length; i++) {
    const raw = input[i];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error(`proof[${i}] must be a JSON object`);
    }
    const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof, timestamp } = raw;
    if (typeof computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(computationEpoch)) {
      throw new Error(`proof[${i}].computationEpoch must be a canonical positive decimal string`);
    }
    const candidate = {
      agentId,
      stateHash,
      computationEpoch: BigInt(computationEpoch),
      x402ReceiptHash,
      zkProof,
    };
    if (timestamp !== undefined) candidate.timestamp = timestamp;
    const result = AgentExecutionProofSchema.safeParse(candidate);
    if (!result.success) {
      const reasons = result.error.issues.map((issue) => issue.message).join(', ');
      throw new Error(`proof[${i}] is invalid: ${reasons}`);
    }
    parsedProofs.push(result.data);
    const serialized = {
      agentId: result.data.agentId,
      stateHash: result.data.stateHash,
      computationEpoch: result.data.computationEpoch.toString(10),
      x402ReceiptHash: result.data.x402ReceiptHash,
      zkProof: result.data.zkProof,
    };
    if (result.data.timestamp !== undefined) serialized.timestamp = result.data.timestamp;
    serializedProofs.push(serialized);
  }
  return { parsedProofs, serializedProofs };
}

function buildReceipt(input, indexText, defaultIndex) {
  const { AgentExecutionProofSchema, SnarkRecursionOptimizer } = require('../dist/index.js');
  const { parsedProofs, serializedProofs } = parseSerializedProofs(input, AgentExecutionProofSchema);
  const index = parseIndex(indexText, parsedProofs.length, defaultIndex);
  const { commitment, proofDigests } = new SnarkRecursionOptimizer().commitProofs(parsedProofs);
  return {
    index,
    proofDigests,
    proof: serializedProofs[index],
    commitment,
  };
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(usage);
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
    return;
  }
  if (parsed.help) {
    console.log(usage);
    return;
  }

  try {
    let input;
    if (parsed.sample) {
      input = SAMPLE_PROOFS;
    } else {
      try {
        input = JSON.parse(readFileSync(parsed.file, 'utf8'));
      } catch (error) {
        throw new Error(`unable to read proofs JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const receipt = buildReceipt(input, parsed.index, parsed.sample ? 1 : 0);
    console.log(JSON.stringify(receipt, null, 2));
  } catch (error) {
    console.error(`Batch receipt build failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { buildReceipt, parseArgs };
