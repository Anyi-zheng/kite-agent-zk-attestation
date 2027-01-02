#!/usr/bin/env node
/**
 * Encode a batch of KiteAgentZKAttestation.anchorAttestation calldata calls
 * from a JSON array of serialized execution proofs.
 *
 * Requires no RPC endpoint, key or built dist/: only viem and the proof JSON.
 *
 * Usage:
 *   node examples/encode-batch-anchor-calls.cjs [proofs.json]
 *   node examples/encode-batch-anchor-calls.cjs --help
 */
const { readFileSync } = require('node:fs');
const { encodeFunctionData, encodePacked, keccak256 } = require('viem');

const ANCHOR_ATTESTATION_ABI = [
  {
    type: 'function',
    name: 'anchorAttestation',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'bytes32' },
      { name: 'stateHash', type: 'bytes32' },
      { name: 'computationEpoch', type: 'uint256' },
      { name: 'x402ReceiptHash', type: 'bytes32' },
      { name: 'zkProof', type: 'bytes' },
    ],
    outputs: [{ name: 'attestationHash', type: 'bytes32' }],
  },
];

const HEX_BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const WHOLE_BYTES = /^0x(?:[0-9a-fA-F]{2})+$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;
const MAX_UINT256 = (1n << 256n) - 1n;
const ZERO_BYTES32 = `0x${'0'.repeat(64)}`;

const SAMPLE_PROOFS = [
  {
    agentId: `0x${'11'.repeat(32)}`,
    stateHash: `0x${'22'.repeat(32)}`,
    computationEpoch: '9007199254740993',
    x402ReceiptHash: `0x${'33'.repeat(32)}`,
    zkProof: '0xabcd',
  },
  {
    agentId: `0x${'11'.repeat(32)}`,
    stateHash: `0x${'44'.repeat(32)}`,
    computationEpoch: '9007199254740994',
    x402ReceiptHash: `0x${'55'.repeat(32)}`,
    zkProof: '0x12345678',
  },
];

const USAGE = [
  'Usage: node examples/encode-batch-anchor-calls.cjs [proofs.json]',
  '',
  'Encodes one anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes) call',
  'per proof in a JSON array (or {"proofs":[...]}) and prints JSON.',
  'proof fields: agentId, stateHash, computationEpoch (positive decimal string),',
  'x402ReceiptHash, zkProof, optional timestamp.',
  'With no arguments, encodes a built-in two-proof sample.',
].join('\n');

function assertBytes32(value, field) {
  if (typeof value !== 'string' || !HEX_BYTES32.test(value)) {
    throw new Error(`${field} must be a 32-byte hex string (0x...)`);
  }
}

function normalizeProof(input, index) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError(`proofs[${index}] must be a JSON object`);
  }
  const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof, timestamp } = input;
  assertBytes32(agentId, `proofs[${index}].agentId`);
  assertBytes32(stateHash, `proofs[${index}].stateHash`);
  assertBytes32(x402ReceiptHash, `proofs[${index}].x402ReceiptHash`);
  if (agentId.toLowerCase() === ZERO_BYTES32) {
    throw new Error(`proofs[${index}].agentId must not be the zero sentinel`);
  }
  if (stateHash.toLowerCase() === ZERO_BYTES32) {
    throw new Error(`proofs[${index}].stateHash must not be the zero sentinel`);
  }
  if (typeof zkProof !== 'string' || !WHOLE_BYTES.test(zkProof)) {
    throw new Error(`proofs[${index}].zkProof must be a non-empty hex string of whole bytes`);
  }
  if (typeof computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(computationEpoch)) {
    throw new Error(`proofs[${index}].computationEpoch must be a canonical positive decimal string`);
  }
  const epoch = BigInt(computationEpoch);
  if (epoch > MAX_UINT256) {
    throw new Error(`proofs[${index}].computationEpoch must fit in uint256`);
  }
  if (timestamp !== undefined && (!Number.isSafeInteger(timestamp) || timestamp <= 0)) {
    throw new Error(`proofs[${index}].timestamp must be a positive safe integer`);
  }
  return { agentId, stateHash, computationEpoch: epoch, x402ReceiptHash, zkProof };
}

function parseProofsDocument(input) {
  const list = Array.isArray(input)
    ? input
    : input && typeof input === 'object' && !Array.isArray(input) && Array.isArray(input.proofs)
      ? input.proofs
      : null;
  if (!list) {
    throw new TypeError('Input must be a JSON array of proofs or an object with a "proofs" array');
  }
  if (list.length === 0) {
    throw new Error('Proof batch must not be empty');
  }
  return list;
}

function buildBatchAnchorCalls(input) {
  const proofs = parseProofsDocument(input).map((raw, index) => normalizeProof(raw, index));
  const calls = proofs.map((proof, index) => {
    const attestationDigest = keccak256(
      encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [proof.agentId, proof.stateHash, proof.computationEpoch, proof.x402ReceiptHash]
      )
    );
    const calldata = encodeFunctionData({
      abi: ANCHOR_ATTESTATION_ABI,
      functionName: 'anchorAttestation',
      args: [
        proof.agentId,
        proof.stateHash,
        proof.computationEpoch,
        proof.x402ReceiptHash,
        proof.zkProof,
      ],
    });
    return {
      index,
      agentId: proof.agentId,
      computationEpoch: proof.computationEpoch.toString(10),
      attestationDigest,
      calldata,
    };
  });
  return {
    function: 'anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes)',
    selector: calls[0].calldata.slice(0, 10),
    count: calls.length,
    calls,
  };
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(USAGE);
    return;
  }
  if (argv.length === 0) {
    console.log(JSON.stringify(buildBatchAnchorCalls(SAMPLE_PROOFS), null, 2));
    return;
  }
  if (argv.length === 1 && !argv[0].startsWith('-')) {
    try {
      const input = JSON.parse(readFileSync(argv[0], 'utf8'));
      console.log(JSON.stringify(buildBatchAnchorCalls(input), null, 2));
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
  ANCHOR_ATTESTATION_ABI,
  SAMPLE_PROOFS,
  parseProofsDocument,
  buildBatchAnchorCalls,
};
