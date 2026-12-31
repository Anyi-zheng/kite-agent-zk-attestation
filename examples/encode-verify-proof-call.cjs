#!/usr/bin/env node
/**
 * Encode and decode IKiteVerifier.verifyProof(bytes,uint256[4]) calldata.
 * Requires no RPC endpoint, key or built dist/: only viem and a proof JSON file.
 *
 * Usage:
 *   node examples/encode-verify-proof-call.cjs [proof.json]
 *   node examples/encode-verify-proof-call.cjs --decode <calldata>
 *   node examples/encode-verify-proof-call.cjs --help
 */
const { readFileSync } = require('node:fs');
const { decodeFunctionData, encodeFunctionData, toHex } = require('viem');

const VERIFY_PROOF_ABI = [
  {
    type: 'function',
    name: 'verifyProof',
    stateMutability: 'view',
    inputs: [
      { name: 'proof', type: 'bytes' },
      { name: 'publicInputs', type: 'uint256[4]' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
];

const HEX_BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const WHOLE_BYTES = /^0x(?:[0-9a-fA-F]{2})+$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;
const MAX_UINT256 = (1n << 256n) - 1n;
const ZERO_BYTES32 = `0x${'0'.repeat(64)}`;

const SAMPLE_PROOF = {
  agentId: `0x${'11'.repeat(32)}`,
  stateHash: `0x${'22'.repeat(32)}`,
  computationEpoch: '42',
  x402ReceiptHash: `0x${'33'.repeat(32)}`,
  zkProof: '0xabcd',
};

const USAGE = [
  'Usage: node examples/encode-verify-proof-call.cjs [proof.json]',
  '       node examples/encode-verify-proof-call.cjs --decode <calldata>',
  '',
  'With no arguments, encodes a sample execution proof for',
  'IKiteVerifier.verifyProof(bytes,uint256[4]) and prints JSON.',
  'proof.json fields: agentId, stateHash, computationEpoch (positive decimal string),',
  'x402ReceiptHash, zkProof.',
].join('\n');

function assertBytes32(value, field) {
  if (typeof value !== 'string' || !HEX_BYTES32.test(value)) {
    throw new Error(`${field} must be a 32-byte hex string (0x...)`);
  }
  if ((field === 'agentId' || field === 'stateHash') && value.toLowerCase() === ZERO_BYTES32) {
    throw new Error(`${field} must not be the zero sentinel`);
  }
}

function normalizeProof(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError('proof input must be a JSON object');
  }
  const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof } = input;
  assertBytes32(agentId, 'agentId');
  assertBytes32(stateHash, 'stateHash');
  assertBytes32(x402ReceiptHash, 'x402ReceiptHash');
  if (typeof zkProof !== 'string' || !WHOLE_BYTES.test(zkProof)) {
    throw new Error('zkProof must be a non-empty hex string of whole bytes');
  }
  if (typeof computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(computationEpoch)) {
    throw new Error('computationEpoch must be a canonical positive decimal string');
  }
  const epoch = BigInt(computationEpoch);
  if (epoch > MAX_UINT256) {
    throw new Error('computationEpoch must fit in uint256');
  }
  return { agentId, stateHash, computationEpoch: epoch, x402ReceiptHash, zkProof };
}

function buildVerifyProofCall(input) {
  const proof = normalizeProof(input);
  const publicInputs = [
    proof.agentId,
    proof.stateHash,
    proof.computationEpoch.toString(10),
    proof.x402ReceiptHash,
  ];
  const calldata = encodeFunctionData({
    abi: VERIFY_PROOF_ABI,
    functionName: 'verifyProof',
    args: [
      proof.zkProof,
      [
        BigInt(proof.agentId),
        BigInt(proof.stateHash),
        proof.computationEpoch,
        BigInt(proof.x402ReceiptHash),
      ],
    ],
  });
  return {
    function: 'verifyProof(bytes,uint256[4])',
    selector: calldata.slice(0, 10),
    publicInputs,
    calldata,
  };
}

function decodeVerifyProofCall(calldata) {
  if (typeof calldata !== 'string' || !WHOLE_BYTES.test(calldata)) {
    throw new Error('calldata must be non-empty whole-byte hex (0x...)');
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: VERIFY_PROOF_ABI, data: calldata });
  } catch {
    throw new Error('calldata is not a valid verifyProof(bytes,uint256[4]) call');
  }
  if (decoded.functionName !== 'verifyProof') {
    throw new Error('calldata does not call verifyProof');
  }
  const [zkProof, inputs] = decoded.args;
  if (!Array.isArray(inputs) || inputs.length !== 4 ||
      inputs.some((value) => typeof value !== 'bigint' || value < 0n || value > MAX_UINT256)) {
    throw new Error('decoded publicInputs are not four uint256 values');
  }
  return {
    zkProof,
    agentId: toHex(inputs[0], { size: 32 }),
    stateHash: toHex(inputs[1], { size: 32 }),
    computationEpoch: inputs[2].toString(10),
    x402ReceiptHash: toHex(inputs[3], { size: 32 }),
  };
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(USAGE);
    return;
  }
  if (argv.length === 2 && argv[0] === '--decode') {
    try {
      console.log(JSON.stringify(decodeVerifyProofCall(argv[1]), null, 2));
    } catch (error) {
      console.error(`Decode failed: ${error.message}`);
      process.exitCode = 1;
    }
    return;
  }
  if (argv.length === 0) {
    console.log(JSON.stringify(buildVerifyProofCall(SAMPLE_PROOF), null, 2));
    return;
  }
  if (argv.length === 1 && !argv[0].startsWith('-')) {
    try {
      const input = JSON.parse(readFileSync(argv[0], 'utf8'));
      console.log(JSON.stringify(buildVerifyProofCall(input), null, 2));
    } catch (error) {
      console.error(`Encode failed: ${error.message}`);
      process.exitCode = 1;
    }
    return;
  }
  console.error(USAGE);
  process.exitCode = 2;
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = {
  VERIFY_PROOF_ABI,
  SAMPLE_PROOF,
  buildVerifyProofCall,
  decodeVerifyProofCall,
};
