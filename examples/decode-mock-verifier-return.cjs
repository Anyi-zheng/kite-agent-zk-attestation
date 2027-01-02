#!/usr/bin/env node
const { decodeFunctionResult, encodeFunctionResult, parseAbi } = require('viem');

const VERIFIER_READ_ABI = parseAbi([
  'function owner() view returns (address)',
  'function shouldPass() view returns (bool)',
]);

const READ_GETTERS = ['owner', 'shouldPass'];
const SAMPLE_OWNER = `0x${'11'.repeat(20)}`;

const usage = [
  'Usage: node examples/decode-mock-verifier-return.cjs [getter 0x<return-data> | -h | --help]',
  '',
  'Getters: owner, shouldPass.',
  'Without arguments, decodes sample return data for both MockGroth16Verifier getters.',
  'The input is the raw hex returned by eth_call, not ABI-encoded calldata.',
].join('\n');

function decodeMockVerifierReturn(functionName, rawData) {
  if (typeof functionName !== 'string' || !READ_GETTERS.includes(functionName)) {
    throw new TypeError(`Unknown read getter: ${String(functionName)}`);
  }
  if (typeof rawData !== 'string') {
    throw new TypeError('return data must be a hex string');
  }
  const data = rawData.trim();
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(data)) {
    throw new Error('return data must be a non-empty even-length hex string');
  }

  try {
    return decodeFunctionResult({
      abi: VERIFIER_READ_ABI,
      functionName,
      data,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new Error(`Unable to decode ${functionName} return data: ${detail}`);
  }
}

function createSampleReturnData(functionName) {
  if (functionName === 'owner') {
    return encodeFunctionResult({
      abi: VERIFIER_READ_ABI,
      functionName,
      result: SAMPLE_OWNER,
    });
  }
  if (functionName === 'shouldPass') {
    return encodeFunctionResult({
      abi: VERIFIER_READ_ABI,
      functionName,
      result: true,
    });
  }
  throw new TypeError(`Unknown read getter: ${String(functionName)}`);
}

function main(argv) {
  if (argv.length === 0) {
    const report = {};
    for (const functionName of READ_GETTERS) {
      const returnData = createSampleReturnData(functionName);
      report[functionName] = {
        functionName,
        returnData,
        result: decodeMockVerifierReturn(functionName, returnData),
      };
    }
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (argv.length !== 2) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  const [functionName, data] = argv;
  try {
    const result = decodeMockVerifierReturn(functionName, data);
    console.log(JSON.stringify({ functionName, result }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = {
  VERIFIER_READ_ABI,
  READ_GETTERS,
  SAMPLE_OWNER,
  createSampleReturnData,
  decodeMockVerifierReturn,
};
