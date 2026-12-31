#!/usr/bin/env node
const { decodeFunctionData, encodeFunctionData, getAddress, parseAbi, zeroAddress } = require('viem');

const OWNERSHIP_ABI = parseAbi([
  'function transferOwnership(address newOwner)',
  'function acceptOwnership()',
]);

const usage = [
  'Usage: node examples/decode-ownership-calldata.cjs [calldata | -h | --help]',
  '',
  'Without arguments, decodes a built-in transferOwnership sample.',
  'With 0x-prefixed calldata, decodes transferOwnership(address) or acceptOwnership()',
  'and prints a JSON summary. A transferOwnership zero address cancels a pending transfer.',
].join('\n');

function decodeOwnershipCalldata(calldata) {
  if (typeof calldata !== 'string' || !/^0x[0-9a-fA-F]*$/.test(calldata) ||
      (calldata.length - 2) % 2 !== 0 || calldata.length < 10) {
    throw new Error('calldata must be a 0x-prefixed hex string with a 4-byte selector');
  }
  const normalized = calldata.toLowerCase();
  const selector = normalized.slice(0, 10);
  const expectedLength = selector === '0xf2fde38b' ? 74 : selector === '0x79ba5097' ? 10 : null;
  if (expectedLength === null) {
    throw new Error('calldata is not a supported ownership call (transferOwnership or acceptOwnership)');
  }
  if (normalized.length !== expectedLength) {
    throw new Error('calldata length does not match the ownership function signature');
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: OWNERSHIP_ABI, data: normalized });
  } catch {
    throw new Error('calldata is not a supported ownership call (transferOwnership or acceptOwnership)');
  }
  if (decoded.functionName === 'transferOwnership') {
    const newOwner = getAddress(decoded.args[0]);
    return {
      selector,
      functionName: 'transferOwnership',
      args: [newOwner],
      cancelsPendingTransfer: newOwner === zeroAddress,
    };
  }
  if (decoded.functionName === 'acceptOwnership') {
    return {
      selector,
      functionName: 'acceptOwnership',
      args: [],
      cancelsPendingTransfer: false,
    };
  }
  throw new Error('calldata is not a supported ownership call (transferOwnership or acceptOwnership)');
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || (args.length === 1 && (args[0] === '' || args[0].startsWith('-')))) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const calldata = args.length === 0
    ? encodeFunctionData({
      abi: OWNERSHIP_ABI,
      functionName: 'transferOwnership',
      args: ['0x1111111111111111111111111111111111111111'],
    })
    : args[0];
  try {
    console.log(JSON.stringify(decodeOwnershipCalldata(calldata), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { decodeOwnershipCalldata };
