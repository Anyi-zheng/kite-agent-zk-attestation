#!/usr/bin/env node
const { encodeFunctionData, parseAbi } = require('viem');

const SET_SHOULD_PASS_ABI = parseAbi(['function setShouldPass(bool _pass)']);
const usage = 'Usage: node examples/encode-set-should-pass-call.cjs <true|false> | -h | --help';

function encodeSetShouldPassCall(value) {
  if (value !== true && value !== false) {
    throw new TypeError('value must be a boolean');
  }
  return encodeFunctionData({
    abi: SET_SHOULD_PASS_ABI,
    functionName: 'setShouldPass',
    args: [value],
  });
}

function parsePassFlag(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error('expected true or false');
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  try {
    const pass = parsePassFlag(argv[0]);
    console.log(encodeSetShouldPassCall(pass));
  } catch (error) {
    console.error(`Unable to encode setShouldPass call: ${error.message}`);
    console.error(usage);
    process.exitCode = 2;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = {
  SET_SHOULD_PASS_ABI,
  encodeSetShouldPassCall,
  parsePassFlag,
};
