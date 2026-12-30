#!/usr/bin/env node
const { decodeFunctionData, encodePacked, keccak256 } = require('viem');

const usage = [
  'Usage: node examples/decode-anchor-calldata.cjs <calldata-hex | -h | --help>',
  '',
  'Decodes anchorAttestation calldata for KiteAgentZKAttestation and prints the',
  'proof fields and packed attestation digest. For example, pass the calldata',
  'produced by examples/encode-anchor-call.cjs.',
].join('\n');

const ANCHOR_ABI = [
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

function decodeAnchorCalldata(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('calldata must be a hex string');
  }
  const calldata = raw.trim();
  if (!/^0x[0-9a-fA-F]+$/.test(calldata) || calldata.length % 2 !== 0 || calldata.length < 10) {
    throw new Error('calldata must be 0x-prefixed even-length hex with a 4-byte selector');
  }

  let decoded;
  try {
    decoded = decodeFunctionData({ abi: ANCHOR_ABI, data: calldata });
  } catch (error) {
    throw new Error(
      `selector does not match anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes): ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  if (decoded.functionName !== 'anchorAttestation') {
    throw new Error('calldata is not an anchorAttestation call');
  }

  const [agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof] = decoded.args;
  return {
    functionName: 'anchorAttestation',
    selector: calldata.slice(0, 10).toLowerCase(),
    agentId,
    stateHash,
    computationEpoch: computationEpoch.toString(10),
    x402ReceiptHash,
    zkProof,
    attestationDigest: keccak256(
      encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [agentId, stateHash, computationEpoch, x402ReceiptHash]
      )
    ),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length !== 1 || args[0].startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(decodeAnchorCalldata(args[0]), null, 2));
  } catch (error) {
    console.error(`Invalid anchorAttestation calldata: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
