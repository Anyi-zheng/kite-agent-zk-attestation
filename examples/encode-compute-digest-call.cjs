#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { encodeFunctionData, zeroHash } = require('viem');

const usage = [
  'Usage: node examples/encode-compute-digest-call.cjs [proof.json | -h | --help]',
  '',
  'Encodes eth_call calldata for KiteAgentZKAttestation.computeAttestationDigest.',
  'Without arguments, encodes a deterministic sample proof.',
  'With a JSON file, expects agentId, stateHash, computationEpoch (canonical positive',
  'decimal string) and x402ReceiptHash fields; extra proof fields are ignored.',
].join('\n');

const COMPUTE_DIGEST_ABI = [{
  type: 'function',
  name: 'computeAttestationDigest',
  stateMutability: 'pure',
  inputs: [
    { name: 'agentId', type: 'bytes32' },
    { name: 'stateHash', type: 'bytes32' },
    { name: 'epoch', type: 'uint256' },
    { name: 'receiptHash', type: 'bytes32' },
  ],
  outputs: [{ name: '', type: 'bytes32' }],
}];

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;
const MAX_UINT256 = 2n ** 256n - 1n;

function parseEpoch(value) {
  if (typeof value !== 'string' || !POSITIVE_DECIMAL.test(value)) {
    throw new Error('computationEpoch must be a canonical positive decimal string');
  }
  const epoch = BigInt(value);
  if (epoch > MAX_UINT256) {
    throw new Error('computationEpoch must be at most 2^256 - 1');
  }
  return epoch;
}

function parseProofInput(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError('proof input must be a JSON object');
  }
  const { agentId, stateHash, computationEpoch, x402ReceiptHash } = raw;
  for (const [field, value] of [
    ['agentId', agentId],
    ['stateHash', stateHash],
    ['x402ReceiptHash', x402ReceiptHash],
  ]) {
    if (typeof value !== 'string' || !BYTES32.test(value)) {
      throw new Error(`${field} must be a 32-byte hex string`);
    }
  }
  if (agentId.toLowerCase() === zeroHash) {
    throw new Error('agentId must not be the zero sentinel');
  }
  if (stateHash.toLowerCase() === zeroHash) {
    throw new Error('stateHash must not be the zero sentinel');
  }
  return {
    agentId,
    stateHash,
    epoch: parseEpoch(computationEpoch),
    x402ReceiptHash,
  };
}

function encodeComputeDigestCall(raw) {
  const proof = parseProofInput(raw);
  return {
    functionName: 'computeAttestationDigest',
    args: [proof.agentId, proof.stateHash, proof.epoch.toString(10), proof.x402ReceiptHash],
    calldata: encodeFunctionData({
      abi: COMPUTE_DIGEST_ABI,
      functionName: 'computeAttestationDigest',
      args: [proof.agentId, proof.stateHash, proof.epoch, proof.x402ReceiptHash],
    }),
  };
}

function sampleInput() {
  return {
    agentId: `0x${'aa'.repeat(32)}`,
    stateHash: `0x${'bb'.repeat(32)}`,
    computationEpoch: '42',
    x402ReceiptHash: `0x${'cc'.repeat(32)}`,
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let input = sampleInput();
  if (args.length === 1) {
    try {
      input = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proof input: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 2;
      input = undefined;
    }
  }
  if (input !== undefined) {
    try {
      console.log(JSON.stringify(encodeComputeDigestCall(input), null, 2));
    } catch (error) {
      console.error(`Invalid proof input: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 2;
    }
  }
}
