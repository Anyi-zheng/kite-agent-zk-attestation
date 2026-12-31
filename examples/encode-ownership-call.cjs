#!/usr/bin/env node
const { encodeFunctionData, getAddress } = require('viem');

const usage = [
  'Usage: node examples/encode-ownership-call.cjs [transfer <newOwner> | accept | -h | --help]',
  '',
  'Encodes two-step ownership calldata for KiteAgentZKAttestation.',
  'Pass the zero address as newOwner to cancel a pending transfer.',
  'accept encodes acceptOwnership() for the current pending owner.',
].join('\n');

const OWNERSHIP_ABI = [
  {
    type: 'function',
    name: 'transferOwnership',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newOwner', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'acceptOwnership',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
];

function encodeTransferOwnership(newOwner) {
  if (typeof newOwner !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(newOwner)) {
    throw new Error('newOwner must be a 20-byte hex address');
  }
  // Normalize to EIP-55 checksum; ABI encoding uses the same 20 bytes for any casing.
  const checksummedNewOwner = getAddress(newOwner.toLowerCase());
  return {
    action: 'transfer',
    newOwner: checksummedNewOwner,
    calldata: encodeFunctionData({
      abi: OWNERSHIP_ABI,
      functionName: 'transferOwnership',
      args: [checksummedNewOwner],
    }),
  };
}

function encodeAcceptOwnership() {
  return {
    action: 'accept',
    calldata: encodeFunctionData({
      abi: OWNERSHIP_ABI,
      functionName: 'acceptOwnership',
      args: [],
    }),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length === 0) {
  console.log(JSON.stringify(encodeTransferOwnership('0x' + '11'.repeat(20)), null, 2));
} else if (args.length === 1 && args[0] === 'accept') {
  console.log(JSON.stringify(encodeAcceptOwnership(), null, 2));
} else if (args.length === 2 && args[0] === 'transfer') {
  try {
    console.log(JSON.stringify(encodeTransferOwnership(args[1]), null, 2));
  } catch (error) {
    console.error(`Invalid arguments: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
} else {
  console.error(usage);
  process.exitCode = 2;
}
