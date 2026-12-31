#!/usr/bin/env node
const { decodeFunctionData, encodeFunctionData, getAddress, parseAbi, toFunctionSelector, zeroHash } = require('viem');

const ABI = parseAbi(['function setAgentOperator(bytes32 agentId, address operator)']);
const SELECTOR = toFunctionSelector('function setAgentOperator(bytes32,address)');
const EXPECTED_LENGTH = 2 + 8 + 64 + 64; // 0x + selector + bytes32 + address

const usage = [
  'Usage: node examples/decode-agent-operator-calldata.cjs [calldata | -h | --help]',
  '',
  'Without arguments, decodes a built-in setAgentOperator(bytes32,address) sample.',
  'With a 0x-prefixed 68-byte calldata argument, prints the decoded agentId,',
  'checksummed operator address, and whether the operator registration is cleared.',
].join('\n');

function decodeAgentOperatorCalldata(calldata) {
  if (typeof calldata !== 'string' || !/^0x[0-9a-fA-F]+$/.test(calldata)) {
    throw new Error('calldata must be a 0x-prefixed hex string');
  }
  if (calldata.length % 2 !== 0) {
    throw new Error('calldata must contain whole bytes');
  }
  if (calldata.length !== EXPECTED_LENGTH) {
    throw new Error(`setAgentOperator calldata must be exactly 68 bytes (got ${(calldata.length - 2) / 2})`);
  }
  const normalized = calldata.toLowerCase();
  const selector = normalized.slice(0, 10);
  if (selector !== SELECTOR) {
    throw new Error(`calldata selector ${selector} does not match setAgentOperator(bytes32,address) (${SELECTOR})`);
  }
  const addressWord = normalized.slice(74);
  if (!/^0{24}$/.test(addressWord.slice(0, 24))) {
    throw new Error('address argument must have 12 zero padding bytes');
  }
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: ABI, data: normalized });
  } catch (error) {
    throw new Error(`Unable to decode setAgentOperator calldata: ${error.message}`);
  }
  const [agentId, operator] = decoded.args;
  if (agentId.toLowerCase() === zeroHash) {
    throw new Error('agentId must not be the zero sentinel');
  }
  const normalizedOperator = getAddress(operator);
  return {
    functionName: 'setAgentOperator',
    selector,
    agentId,
    operator: normalizedOperator,
    clearsOperator: /^0x0{40}$/.test(normalizedOperator),
  };
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || argv.some((arg) => arg === '' || arg.startsWith('-'))) {
    console.error(usage);
    return 2;
  }
  try {
    const calldata = argv.length === 0
      ? encodeFunctionData({
        abi: ABI,
        functionName: 'setAgentOperator',
        args: ['0x' + '11'.repeat(32), '0x52908400098527886E0F7030069857D2E4169EE7'],
      })
      : argv[0];
    console.log(JSON.stringify(decodeAgentOperatorCalldata(calldata), null, 2));
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { decodeAgentOperatorCalldata };
