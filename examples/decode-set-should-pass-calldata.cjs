#!/usr/bin/env node
const { decodeFunctionData, encodeFunctionData, parseAbi, toFunctionSelector } = require('viem');

const SET_SHOULD_PASS_ABI = parseAbi(['function setShouldPass(bool shouldPass)']);
const SELECTOR = toFunctionSelector('function setShouldPass(bool)');
const EXPECTED_LENGTH = 2 + 8 + 64; // 0x + selector + bool word
const BOOL_WORD = /^0{63}[01]$/;

const usage = [
  'Usage: node examples/decode-set-should-pass-calldata.cjs [calldata | -h | --help]',
  '',
  'Without arguments, decodes a built-in setShouldPass(bool) sample calldata.',
  'With 0x-prefixed 36-byte calldata, prints the decoded setShouldPass argument',
  'and exits 1 when the selector, length, or canonical bool word is invalid.',
].join('\n');

function decodeSetShouldPassCalldata(calldata) {
  if (typeof calldata !== 'string' || !/^0x[0-9a-fA-F]+$/.test(calldata)) {
    throw new Error('calldata must be a 0x-prefixed hex string');
  }
  if (calldata.length % 2 !== 0) {
    throw new Error('calldata must contain whole bytes');
  }
  if (calldata.length !== EXPECTED_LENGTH) {
    throw new Error(`setShouldPass calldata must be exactly 36 bytes (got ${(calldata.length - 2) / 2})`);
  }
  const normalized = calldata.toLowerCase();
  const selector = normalized.slice(0, 10);
  if (selector !== SELECTOR) {
    throw new Error(`calldata selector ${selector} does not match setShouldPass(bool) (${SELECTOR})`);
  }
  const boolWord = normalized.slice(10);
  if (!BOOL_WORD.test(boolWord)) {
    throw new Error('setShouldPass bool argument must be canonically encoded as 0 or 1');
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: SET_SHOULD_PASS_ABI, data: normalized });
  } catch (error) {
    throw new Error(`Unable to decode setShouldPass calldata: ${error instanceof Error ? error.message : String(error)}`);
  }
  const [shouldPass] = decoded.args;
  return {
    functionName: decoded.functionName,
    selector,
    shouldPass,
  };
}

function sampleCalldata(shouldPass) {
  return encodeFunctionData({
    abi: SET_SHOULD_PASS_ABI,
    functionName: 'setShouldPass',
    args: [shouldPass],
  });
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || argv[0]?.startsWith('-') || argv[0] === '') {
    console.error(usage);
    return 2;
  }
  try {
    const calldata = argv.length === 0 ? sampleCalldata(true) : argv[0];
    console.log(JSON.stringify(decodeSetShouldPassCalldata(calldata), null, 2));
    return 0;
  } catch (error) {
    console.error(`setShouldPass calldata decode failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  SET_SHOULD_PASS_ABI,
  SELECTOR,
  decodeSetShouldPassCalldata,
  sampleCalldata,
};
