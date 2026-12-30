#!/usr/bin/env node
/**
 * Decodes revert data produced by the KiteAgentZKAttestation registry (and the
 * standard Solidity Error/Panic errors) into a readable signature.
 *
 * Usage:
 *   node examples/decode-revert-reason.cjs [revert-data | -h | --help]
 *
 * Without arguments, decodes a sample StaleComputationEpoch(2, 1) revert.
 * Requires `npm ci` so `viem` is available.
 */
const { decodeErrorResult, encodeErrorResult } = require('viem');

const REVERT_ERROR_ABI = [
  { type: 'error', name: 'Error', inputs: [{ name: 'reason', type: 'string' }] },
  { type: 'error', name: 'Panic', inputs: [{ name: 'code', type: 'uint256' }] },
  { type: 'error', name: 'InvalidProof', inputs: [] },
  {
    type: 'error',
    name: 'StaleComputationEpoch',
    inputs: [
      { name: 'provided', type: 'uint256' },
      { name: 'current', type: 'uint256' },
    ],
  },
  {
    type: 'error',
    name: 'AttestationAlreadyExists',
    inputs: [{ name: 'digest', type: 'bytes32' }],
  },
  { type: 'error', name: 'Unauthorized', inputs: [] },
  {
    type: 'error',
    name: 'InvalidVerifier',
    inputs: [{ name: 'verifierAddress', type: 'address' }],
  },
  { type: 'error', name: 'EmptyAgentId', inputs: [] },
  { type: 'error', name: 'EmptyStateHash', inputs: [] },
];

const USAGE = [
  'Usage: node examples/decode-revert-reason.cjs [revert-data | -h | --help]',
  '',
  'Decodes a 0x-prefixed revert payload using the registry error ABI.',
  'Without arguments, decodes a sample StaleComputationEpoch(2, 1) revert.',
].join('\n');

function isValidRevertData(value) {
  return typeof value === 'string'
    && /^0x(?:[0-9a-fA-F]{2})+$/.test(value)
    && value.length >= 10;
}

function decodeRevertData(data) {
  if (!isValidRevertData(data)) {
    throw new TypeError('revert data must be a 0x-prefixed hex string with a 4-byte selector');
  }
  return decodeErrorResult({ abi: REVERT_ERROR_ABI, data });
}

function formatDecodedError(decoded) {
  const args = (decoded.args ?? []).map((arg) => String(arg)).join(', ');
  return `${decoded.errorName}(${args})`;
}

function main(argv) {
  const args = argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(USAGE);
    return 0;
  }
  if (args.length > 1 || (args.length === 1 && args[0].startsWith('-'))) {
    console.error(USAGE);
    return 2;
  }

  let data = args[0];
  if (data === undefined) {
    data = encodeErrorResult({
      abi: REVERT_ERROR_ABI,
      errorName: 'StaleComputationEpoch',
      args: [2n, 1n],
    });
  }
  if (!isValidRevertData(data)) {
    console.error('Invalid revert data: expected a 0x-prefixed hex string with a 4-byte selector');
    return 2;
  }
  try {
    console.log(formatDecodedError(decodeRevertData(data)));
    return 0;
  } catch (error) {
    console.error(`Unable to decode revert data: ${error.message}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv);
}

module.exports = {
  REVERT_ERROR_ABI,
  decodeRevertData,
  formatDecodedError,
  isValidRevertData,
  main,
};
