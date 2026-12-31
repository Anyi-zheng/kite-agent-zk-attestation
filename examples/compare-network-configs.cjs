#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { getAddress } = require('viem');

const usage = [
  'Usage: node examples/compare-network-configs.cjs [left.json right.json | -h | --help]',
  '',
  'Without arguments, compares the bundled Kite Testnet and Mainnet presets.',
  'With two JSON files, validates both network configs through KiteZKAttestationRelay,',
  'normalizes contract addresses to EIP-55 checksum form, and prints their',
  'field-by-field differences as JSON.',
  'Exit codes: 0 identical, 1 differences found, 2 usage, read or validation error.',
].join('\n');

const FIELDS = ['name', 'chainId', 'rpcUrl', 'contractAddress', 'facilitatorUrl'];

function normalizeConfig(candidate) {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    throw new Error('network config must be an object');
  }
  for (const key of Object.keys(candidate)) {
    if (!FIELDS.includes(key)) {
      throw new Error(`Unknown network config field: ${key}`);
    }
  }
  const { KiteZKAttestationRelay } = require('../dist/index.js');
  const snapshot = new KiteZKAttestationRelay(candidate).getNetworkConfig();
  return {
    ...snapshot,
    contractAddress: getAddress(snapshot.contractAddress),
  };
}

function compareConfigs(left, right) {
  const differences = [];
  for (const field of FIELDS) {
    if (left[field] !== right[field]) {
      differences.push({ field, left: left[field], right: right[field] });
    }
  }
  return { equal: differences.length === 0, differences };
}

function readConfig(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read network config: ${error.message}`);
  }
  return normalizeConfig(parsed);
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if ((args.length !== 0 && args.length !== 2) || args.some(arg => arg === '' || arg.startsWith('-'))) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let left;
  let right;
  try {
    if (args.length === 0) {
      const { KITE_TESTNET_CONFIG, KITE_MAINNET_CONFIG } = require('../dist/index.js');
      left = normalizeConfig(KITE_TESTNET_CONFIG);
      right = normalizeConfig(KITE_MAINNET_CONFIG);
    } else {
      left = readConfig(args[0]);
      right = readConfig(args[1]);
    }
  } catch (error) {
    console.error(`Invalid network config: ${error.message}`);
    process.exitCode = 2;
  }
  if (left !== undefined && right !== undefined) {
    const result = compareConfigs(left, right);
    console.log(JSON.stringify(result, null, 2));
    if (!result.equal) process.exitCode = 1;
  }
}
