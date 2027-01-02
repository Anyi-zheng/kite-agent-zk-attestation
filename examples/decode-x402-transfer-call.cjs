#!/usr/bin/env node
/**
 * Decode an EIP-3009 transferWithAuthorization calldata blob into JSON.
 *
 * Requires no RPC endpoint, key or built dist/: only viem.
 *
 * Usage:
 *   node examples/decode-x402-transfer-call.cjs [calldata | calldata.txt | calldata.json | -h | --help]
 */
const { readFileSync } = require('node:fs');
const { decodeFunctionData, encodeFunctionData, getAddress, toFunctionSelector } = require('viem');

const TRANSFER_WITH_AUTHORIZATION_ABI = [
  {
    type: 'function',
    name: 'transferWithAuthorization',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'validAfter', type: 'uint256' },
      { name: 'validBefore', type: 'uint256' },
      { name: 'nonce', type: 'bytes32' },
      { name: 'v', type: 'uint8' },
      { name: 'r', type: 'bytes32' },
      { name: 's', type: 'bytes32' },
    ],
    outputs: [],
  },
];

const SELECTOR = toFunctionSelector(
  'transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)'
);
const CALLDATA_BYTES = 4 + 9 * 32;
const WHOLE_BYTE_HEX = /^0x(?:[0-9a-fA-F]{2})+$/;

const USAGE = [
  'Usage: node examples/decode-x402-transfer-call.cjs [calldata | file | -h | --help]',
  '',
  'Decodes an EIP-3009 transferWithAuthorization call and prints JSON.',
  'The argument may be a 0x-prefixed calldata string, a text file containing',
  'the hex string, or a JSON file with a "calldata" field.',
  'With no arguments, decodes a built-in deterministic sample.',
].join('\n');

const SAMPLE_CALLDATA = encodeFunctionData({
  abi: TRANSFER_WITH_AUTHORIZATION_ABI,
  functionName: 'transferWithAuthorization',
  args: [
    '0x' + '11'.repeat(20),
    '0x' + '22'.repeat(20),
    1000000n,
    0n,
    4102444800n,
    '0x' + '11'.repeat(32),
    27,
    '0x' + 'ab'.repeat(32),
    '0x' + 'cd'.repeat(32),
  ],
});

class InputError extends Error {}

function decodeTransferCalldata(raw) {
  if (typeof raw !== 'string' || !WHOLE_BYTE_HEX.test(raw)) {
    throw new Error('calldata must be a 0x-prefixed even-length hex byte string');
  }
  if ((raw.length - 2) / 2 !== CALLDATA_BYTES) {
    throw new Error(`calldata must be exactly ${CALLDATA_BYTES} bytes`);
  }
  const selector = raw.slice(0, 10).toLowerCase();
  if (selector !== SELECTOR.toLowerCase()) {
    throw new Error(`selector ${selector} does not match transferWithAuthorization (${SELECTOR})`);
  }
  const decoded = decodeFunctionData({
    abi: TRANSFER_WITH_AUTHORIZATION_ABI,
    data: raw,
  });
  if (decoded.functionName !== 'transferWithAuthorization' || decoded.args.length !== 9) {
    throw new Error('calldata did not decode as transferWithAuthorization with 9 arguments');
  }
  const [from, to, value, validAfter, validBefore, nonce, v, r, s] = decoded.args;
  return {
    functionName: 'transferWithAuthorization',
    selector: SELECTOR,
    from: getAddress(String(from).toLowerCase()),
    to: getAddress(String(to).toLowerCase()),
    value: value.toString(10),
    validAfter: validAfter.toString(10),
    validBefore: validBefore.toString(10),
    nonce: String(nonce).toLowerCase(),
    v: Number(v),
    r: String(r).toLowerCase(),
    s: String(s).toLowerCase(),
  };
}

function loadCalldata(argument) {
  if (argument.startsWith('0x') || argument.startsWith('0X')) return argument;
  let text;
  try {
    text = readFileSync(argument, 'utf8');
  } catch (error) {
    throw new InputError(`Unable to read calldata file: ${error.message}`);
  }
  let value = text.trim();
  if (!value) throw new InputError('calldata file is empty');
  if (value.startsWith('{')) {
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      throw new InputError(`Unable to parse calldata JSON: ${error.message}`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new InputError('JSON file must contain a "calldata" field');
    }
    const keys = Object.keys(parsed);
    for (const key of keys) {
      if (key !== 'calldata') throw new InputError(`JSON file has unexpected field: ${key}`);
    }
    if (typeof parsed.calldata !== 'string') {
      throw new InputError('JSON file must contain a string "calldata" field');
    }
    value = parsed.calldata.trim();
    if (!value) throw new InputError('JSON "calldata" field is empty');
  }
  return value;
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(USAGE);
} else if (args.length > 1 || args[0]?.startsWith('-') || args[0] === '') {
  console.error(USAGE);
  process.exitCode = 2;
} else if (args.length === 0) {
  console.log(JSON.stringify(decodeTransferCalldata(SAMPLE_CALLDATA), null, 2));
} else {
  let raw;
  try {
    raw = loadCalldata(args[0]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
  if (raw !== undefined) {
    try {
      console.log(JSON.stringify(decodeTransferCalldata(raw), null, 2));
    } catch (error) {
      console.error(`Invalid transferWithAuthorization calldata: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  }
}
