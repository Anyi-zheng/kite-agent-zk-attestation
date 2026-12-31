#!/usr/bin/env node
const { decodeFunctionData, encodeFunctionData, getAddress, parseAbi, zeroAddress } = require('viem');

const SET_VERIFIER_ABI = parseAbi(['function setVerifier(address _newVerifier)']);
const SET_VERIFIER_SELECTOR = '0x5437988d';
const SET_VERIFIER_CALL_LENGTH = 74;

const usage = [
  'Usage: node examples/decode-set-verifier-calldata.cjs [calldata | -h | --help]',
  '',
  'Without arguments, decodes a built-in setVerifier(address) sample.',
  'With 0x-prefixed calldata, decodes a setVerifier(address) call and prints a JSON summary.',
  'The decoded verifier address is returned in EIP-55 checksummed form.',
].join('\n');

function decodeSetVerifierCalldata(calldata) {
  if (typeof calldata !== 'string' || !/^0x[0-9a-fA-F]*$/.test(calldata) ||
      (calldata.length - 2) % 2 !== 0 || calldata.length < 10) {
    throw new Error('calldata must be a 0x-prefixed hex string with a 4-byte selector');
  }
  const normalized = calldata.toLowerCase();
  if (normalized.slice(0, 10) !== SET_VERIFIER_SELECTOR) {
    throw new Error('calldata is not a setVerifier(address) call');
  }
  if (normalized.length !== SET_VERIFIER_CALL_LENGTH) {
    throw new Error('calldata length does not match the setVerifier(address) signature');
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: SET_VERIFIER_ABI, data: normalized });
  } catch {
    throw new Error('calldata is not a setVerifier(address) call');
  }
  if (decoded.functionName !== 'setVerifier' || decoded.args?.length !== 1) {
    throw new Error('calldata is not a setVerifier(address) call');
  }
  const newVerifier = getAddress(decoded.args[0]);
  return {
    selector: SET_VERIFIER_SELECTOR,
    functionName: 'setVerifier',
    args: [newVerifier],
    isZeroAddress: newVerifier === zeroAddress,
  };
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
      abi: SET_VERIFIER_ABI,
      functionName: 'setVerifier',
      args: ['0x' + '11'.repeat(20)],
    })
    : args[0];
  try {
    console.log(JSON.stringify(decodeSetVerifierCalldata(calldata), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { decodeSetVerifierCalldata };
