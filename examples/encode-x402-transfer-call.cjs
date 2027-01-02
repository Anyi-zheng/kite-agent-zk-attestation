#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { encodeFunctionData, getAddress } = require('viem');

const usage = [
  'Usage: node examples/encode-x402-transfer-call.cjs [authorization.json | -h | --help]',
  '',
  'Encodes an EIP-3009 transferWithAuthorization call for an x402 settlement token.',
  'With a JSON file, expects {"from":"0x...","to":"0x...","value":"<uint256>",',
  '"validAfter":"<uint256>","validBefore":"<uint256>","nonce":"0x<32 bytes>",',
  '"v":27|28,"r":"0x<32 bytes>","s":"0x<32 bytes>"}.',
  'Numeric fields accept decimal strings (recommended for uint256) or safe integers.',
  'Without arguments, encodes a deterministic sample authorization.',
].join('\n');

const MAX_UINT256 = 2n ** 256n - 1n;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const UINT_DECIMAL = /^(0|[1-9][0-9]*)$/;
const AUTHORIZATION_FIELDS = new Set([
  'from',
  'to',
  'value',
  'validAfter',
  'validBefore',
  'nonce',
  'v',
  'r',
  's',
]);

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

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseUint(value, field) {
  let parsed;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    parsed = BigInt(value);
  } else if (typeof value === 'string' && UINT_DECIMAL.test(value)) {
    parsed = BigInt(value);
  } else {
    throw new Error(`${field} must be a non-negative decimal integer`);
  }
  if (parsed > MAX_UINT256) {
    throw new Error(`${field} must fit in uint256`);
  }
  return parsed;
}

function parseAddress(value, field) {
  if (typeof value !== 'string' || !ADDRESS.test(value)) {
    throw new Error(`${field} must be a 20-byte hex address`);
  }
  // ABI encoding uses the same 20 bytes for any casing; normalize to EIP-55 for display.
  return getAddress(value.toLowerCase());
}

function parseBytes32(value, field) {
  if (typeof value !== 'string' || !BYTES32.test(value)) {
    throw new Error(`${field} must be a 32-byte hex string`);
  }
  return value.toLowerCase();
}

function parseV(value) {
  if (value !== 27 && value !== 28) {
    throw new Error('v must be 27 or 28');
  }
  return value;
}

function encodeAuthorization(raw) {
  if (!isPlainObject(raw)) {
    throw new Error('authorization must be a JSON object');
  }
  for (const key of Object.keys(raw)) {
    if (!AUTHORIZATION_FIELDS.has(key)) {
      throw new Error(`unknown field: ${key}`);
    }
  }
  const from = parseAddress(raw.from, 'from');
  const to = parseAddress(raw.to, 'to');
  const value = parseUint(raw.value, 'value');
  const validAfter = parseUint(raw.validAfter, 'validAfter');
  const validBefore = parseUint(raw.validBefore, 'validBefore');
  const nonce = parseBytes32(raw.nonce, 'nonce');
  const v = parseV(raw.v);
  const r = parseBytes32(raw.r, 'r');
  const s = parseBytes32(raw.s, 's');

  const calldata = encodeFunctionData({
    abi: TRANSFER_WITH_AUTHORIZATION_ABI,
    functionName: 'transferWithAuthorization',
    args: [from, to, value, validAfter, validBefore, nonce, v, r, s],
  });

  return {
    from,
    to,
    value: value.toString(10),
    validAfter: validAfter.toString(10),
    validBefore: validBefore.toString(10),
    nonce,
    v,
    r,
    s,
    calldata,
  };
}

const SAMPLE_AUTHORIZATION = {
  from: '0x' + '11'.repeat(20),
  to: '0x' + '22'.repeat(20),
  value: '1000000',
  validAfter: '0',
  validBefore: '4102444800',
  nonce: '0x' + '11'.repeat(32),
  v: 27,
  r: '0x' + 'ab'.repeat(32),
  s: '0x' + 'cd'.repeat(32),
};

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length === 0) {
  console.log(JSON.stringify(encodeAuthorization(SAMPLE_AUTHORIZATION), null, 2));
} else if (args.length === 1 && !args[0].startsWith('-')) {
  try {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      throw new Error(`unable to read authorization JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log(JSON.stringify(encodeAuthorization(parsed), null, 2));
  } catch (error) {
    console.error(`Invalid authorization: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
} else {
  console.error(usage);
  process.exitCode = 2;
}
