#!/usr/bin/env node
const { encodeFunctionData, getAddress, zeroAddress } = require('viem');

const usage = [
  'Usage: node examples/encode-set-verifier-call.cjs [verifier-address | -h | --help]',
  '',
  'Encodes setVerifier(address _newVerifier) calldata for KiteAgentZKAttestation.',
  'The verifier must be a 20-byte hex address and must not be the zero address.',
  'On-chain setVerifier also requires the address to have deployed bytecode.',
].join('\n');

const SET_VERIFIER_ABI = [{
  type: 'function',
  name: 'setVerifier',
  stateMutability: 'nonpayable',
  inputs: [{ name: '_newVerifier', type: 'address' }],
  outputs: [],
}];

function encodeSetVerifier(verifier) {
  if (typeof verifier !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(verifier)) {
    throw new Error('verifier must be a 20-byte hex address');
  }
  if (verifier.toLowerCase() === zeroAddress) {
    throw new Error('verifier must not be the zero address');
  }
  // Normalize to EIP-55 checksum; ABI encoding uses the same 20 bytes for any casing.
  const checksummedVerifier = getAddress(verifier.toLowerCase());
  return {
    verifier: checksummedVerifier,
    calldata: encodeFunctionData({
      abi: SET_VERIFIER_ABI,
      functionName: 'setVerifier',
      args: [checksummedVerifier],
    }),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 0) {
  console.log(JSON.stringify(encodeSetVerifier('0x' + '11'.repeat(20)), null, 2));
} else {
  try {
    console.log(JSON.stringify(encodeSetVerifier(args[0]), null, 2));
  } catch (error) {
    console.error(`Invalid arguments: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
