#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { encodeFunctionData, getAddress } = require('viem');

const usage = [
  'Usage: node examples/encode-x402-authorization-state-call.cjs [authorization-state.json | -h | --help]',
  '',
  'Encodes an ERC-3009 authorizationState(address,bytes32) eth_call for an x402 settlement token.',
  'With a JSON file, expects {"authorizer":"0x...","nonce":"0x<32 bytes>"}.',
  'Without arguments, encodes a deterministic sample authorization-state query.',
].join('\n');

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const QUERY_FIELDS = new Set(['authorizer', 'nonce']);

const AUTHORIZATION_STATE_ABI = [
  {
    type: 'function',
    name: 'authorizationState',
    stateMutability: 'view',
    inputs: [
      { name: 'authorizer', type: 'address' },
      { name: 'nonce', type: 'bytes32' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function encodeAuthorizationStateQuery(raw) {
  if (!isPlainObject(raw)) {
    throw new Error('authorization state query must be a JSON object');
  }
  for (const key of Object.keys(raw)) {
    if (!QUERY_FIELDS.has(key)) {
      throw new Error(`unknown field: ${key}`);
    }
  }
  const authorizer = parseAddress(raw.authorizer, 'authorizer');
  const nonce = parseBytes32(raw.nonce, 'nonce');

  const calldata = encodeFunctionData({
    abi: AUTHORIZATION_STATE_ABI,
    functionName: 'authorizationState',
    args: [authorizer, nonce],
  });

  return { authorizer, nonce, calldata };
}

const SAMPLE_QUERY = {
  authorizer: '0x' + '11'.repeat(20),
  nonce: '0x' + '22'.repeat(32),
};

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length === 0) {
  console.log(JSON.stringify(encodeAuthorizationStateQuery(SAMPLE_QUERY), null, 2));
} else if (args.length === 1 && !args[0].startsWith('-')) {
  try {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      throw new Error(`unable to read authorization state JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log(JSON.stringify(encodeAuthorizationStateQuery(parsed), null, 2));
  } catch (error) {
    console.error(`Invalid authorization state query: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
} else {
  console.error(usage);
  process.exitCode = 2;
}
