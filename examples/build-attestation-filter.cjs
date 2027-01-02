#!/usr/bin/env node
const { isAddress, keccak256, pad, stringToHex } = require('viem');

const EVENT_SIGNATURE =
  'AttestationAnchored(bytes32,bytes32,bytes32,uint256,address,bytes32)';
const EVENT_TOPIC = keccak256(stringToHex(EVENT_SIGNATURE));

const usage = [
  'Usage: node examples/build-attestation-filter.cjs [options]',
  '',
  'Builds an eth_getLogs filter for the KiteAgentZKAttestation AttestationAnchored event.',
  'Event topics are ordered as: signature, attestationHash, agentId, attestor.',
  'Omitted filters keep their topic position with null so later filters stay aligned.',
  '',
  'Options:',
  '  --attestation-hash <bytes32>  Filter by the anchored attestation digest (topic 1)',
  '  --agent-id <bytes32>          Filter by agentId (topic 2)',
  '  --attestor <address>          Filter by attestor address (topic 3)',
  '  --address <address>           Include the contract address in the filter',
  '  -h, --help                    Show this help',
].join('\n');

const VALUE_FLAGS = new Map([
  ['--attestation-hash', 'attestationHash'],
  ['--agent-id', 'agentId'],
  ['--attestor', 'attestor'],
  ['--address', 'address'],
]);

function parseArgs(argv) {
  const values = {};
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      help = true;
      continue;
    }
    const key = VALUE_FLAGS.get(arg);
    if (!key) {
      throw new Error(`Unknown argument "${arg}"`);
    }
    if (Object.hasOwn(values, key)) {
      throw new Error(`Duplicate option "${arg}"`);
    }
    const value = argv[++i];
    if (value === undefined || value.startsWith('-')) {
      throw new Error(`Missing value for "${arg}"`);
    }
    values[key] = value;
  }

  return { help, values };
}

function normalizeBytes32(value, label) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${label} must be a 32-byte hex string`);
  }
  return value.toLowerCase();
}

function normalizeAddress(value, label) {
  if (!isAddress(value, { strict: false })) {
    throw new Error(`${label} must be a 20-byte hex address`);
  }
  return value.toLowerCase();
}

function buildFilter(values) {
  const indexedValues = [
    values.attestationHash === undefined
      ? null
      : normalizeBytes32(values.attestationHash, 'attestationHash'),
    values.agentId === undefined
      ? null
      : normalizeBytes32(values.agentId, 'agentId'),
    values.attestor === undefined
      ? null
      : pad(normalizeAddress(values.attestor, 'attestor'), { size: 32 }).toLowerCase(),
  ];

  let lastSelected = -1;
  for (let i = 0; i < indexedValues.length; i++) {
    if (indexedValues[i] !== null) lastSelected = i;
  }

  const topics = [EVENT_TOPIC];
  for (let i = 0; i <= lastSelected; i++) {
    topics.push(indexedValues[i]);
  }

  const filter = {};
  if (values.address !== undefined) {
    filter.address = normalizeAddress(values.address, 'address');
  }
  filter.topics = topics;
  return filter;
}

try {
  const { help, values } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(usage);
  } else {
    console.log(JSON.stringify(buildFilter(values), null, 2));
  }
} catch (error) {
  console.error(`Attestation filter error: ${error.message}`);
  console.error(usage);
  process.exitCode = 2;
}
