#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { decodeEventLog, encodeEventTopics, parseAbi, toEventSelector } = require('viem');

const REGISTRY_EVENTS = parseAbi([
  'event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner)',
  'event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)',
  'event VerifierUpdated(address indexed oldVerifier, address indexed newVerifier)',
  'event AgentOperatorUpdated(bytes32 indexed agentId, address indexed previousOperator, address indexed newOperator)',
]);

const KNOWN_TOPICS = new Set(REGISTRY_EVENTS.map((event) => toEventSelector(event).toLowerCase()));

const usage = [
  'Usage: node examples/decode-registry-config-logs.cjs [log.json | -h | --help]',
  '',
  'Without arguments, decodes deterministic sample logs for OwnershipTransferStarted,',
  'OwnershipTransferred, VerifierUpdated, and AgentOperatorUpdated.',
  'With a JSON file, expects an object with "topics" and "data" fields from an',
  'eth_getLogs or eth_getTransactionReceipt result and prints the decoded event.',
].join('\n');

function decodeConfigLog(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError('log must be an object');
  }
  const { topics, data } = raw;
  if (!Array.isArray(topics) || topics.length === 0 || !topics.every(
    (topic) => typeof topic === 'string' && /^0x[0-9a-fA-F]{64}$/.test(topic),
  )) {
    throw new TypeError('log.topics must be a non-empty array of 32-byte hex topics');
  }
  if (typeof data !== 'string' || !/^0x[0-9a-fA-F]*$/.test(data)) {
    throw new TypeError('log.data must be a hex string');
  }
  if (!KNOWN_TOPICS.has(topics[0].toLowerCase())) {
    const error = new Error(`Unsupported registry event topic: ${topics[0]}`);
    error.code = 'UNSUPPORTED_EVENT';
    throw error;
  }
  const decoded = decodeEventLog({ abi: REGISTRY_EVENTS, topics, data });
  return { eventName: decoded.eventName, args: { ...decoded.args } };
}

function sampleLogs() {
  const owner = '0x' + '11'.repeat(20);
  const replacement = '0x' + '22'.repeat(20);
  const agentId = '0x' + 'aa'.repeat(32);
  const make = (eventName, args) => ({
    topics: encodeEventTopics({ abi: REGISTRY_EVENTS, eventName, args }),
    data: '0x',
  });
  return [
    make('OwnershipTransferStarted', { previousOwner: owner, newOwner: replacement }),
    make('OwnershipTransferred', { previousOwner: owner, newOwner: replacement }),
    make('VerifierUpdated', { oldVerifier: owner, newVerifier: replacement }),
    make('AgentOperatorUpdated', {
      agentId,
      previousOperator: owner,
      newOperator: replacement,
    }),
  ];
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-') || args[0] === '') {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 0) {
  const decoded = sampleLogs().map(decodeConfigLog);
  console.log(JSON.stringify(decoded, null, 2));
} else {
  let raw;
  try {
    raw = JSON.parse(readFileSync(args[0], 'utf8'));
  } catch (error) {
    console.error(`Unable to read log file: ${error.message}`);
    process.exitCode = 2;
    raw = undefined;
  }
  if (raw !== undefined) {
    try {
      const decoded = decodeConfigLog(raw);
      console.log(JSON.stringify(decoded, null, 2));
    } catch (error) {
      console.error(error.code === 'UNSUPPORTED_EVENT' ? error.message : `Invalid log: ${error.message}`);
      process.exitCode = error.code === 'UNSUPPORTED_EVENT' ? 1 : 2;
    }
  }
}
