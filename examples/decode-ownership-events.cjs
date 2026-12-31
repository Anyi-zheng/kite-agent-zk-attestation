#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { decodeEventLog, encodeEventTopics, keccak256, toHex } = require('viem');

// Ownership events emitted by KiteAgentZKAttestation's two-step ownership handover.
const OWNERSHIP_EVENT_ABI = [
  {
    type: 'event',
    name: 'OwnershipTransferStarted',
    inputs: [
      { name: 'previousOwner', type: 'address', indexed: true },
      { name: 'newOwner', type: 'address', indexed: true },
    ],
  },
  {
    type: 'event',
    name: 'OwnershipTransferred',
    inputs: [
      { name: 'previousOwner', type: 'address', indexed: true },
      { name: 'newOwner', type: 'address', indexed: true },
    ],
  },
];

const TOPIC_TO_EVENT = new Map(
  OWNERSHIP_EVENT_ABI.map((event) => [
    encodeEventTopics({ abi: OWNERSHIP_EVENT_ABI, eventName: event.name })[0].toLowerCase(),
    event.name,
  ])
);

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_TOPIC = /^0x0{24}[0-9a-fA-F]{40}$/;

/**
 * Decodes OwnershipTransferStarted / OwnershipTransferred logs in input order.
 * Logs whose topic0 belongs to another event are skipped; malformed ownership
 * logs are rejected instead of being silently dropped.
 */
function decodeOwnershipEvents(logs) {
  if (!Array.isArray(logs)) {
    throw new TypeError('logs must be an array');
  }

  const events = [];
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    if (typeof log !== 'object' || log === null || Array.isArray(log)) {
      throw new TypeError(`log ${i} must be an object`);
    }
    const topics = log.topics;
    if (!Array.isArray(topics) || topics.length === 0 || typeof topics[0] !== 'string' ||
        !BYTES32.test(topics[0])) {
      throw new TypeError(`log ${i} must have a 32-byte hex topic0`);
    }

    const eventName = TOPIC_TO_EVENT.get(topics[0].toLowerCase());
    if (eventName === undefined) continue;

    if (topics.length !== 3 || !ADDRESS_TOPIC.test(topics[1]) || !ADDRESS_TOPIC.test(topics[2])) {
      throw new TypeError(`log ${i} ${eventName} must carry previousOwner and newOwner address topics`);
    }
    if (log.data !== '0x') {
      throw new TypeError(`log ${i} ${eventName} must not contain extra data`);
    }

    // viem matches the ABI signature case-sensitively; canonicalize topic0 after our lookup.
    const decoded = decodeEventLog({
      abi: OWNERSHIP_EVENT_ABI,
      eventName,
      topics: [topics[0].toLowerCase(), topics[1], topics[2]],
      data: '0x',
    });
    events.push({
      eventName,
      previousOwner: decoded.args.previousOwner,
      newOwner: decoded.args.newOwner,
    });
  }
  return events;
}

function sampleLogs() {
  const zero = '0x0000000000000000000000000000000000000000';
  const owner = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
  const nextOwner = '0x1234567890abcdef1234567890abcdef12345678';
  const ownershipTopic = (eventName, previousOwner, newOwner) =>
    encodeEventTopics({
      abi: OWNERSHIP_EVENT_ABI,
      eventName,
      args: { previousOwner, newOwner },
    });
  return [
    { topics: ownershipTopic('OwnershipTransferred', zero, owner), data: '0x' },
    { topics: ownershipTopic('OwnershipTransferStarted', owner, nextOwner), data: '0x' },
    { topics: [keccak256(toHex('UnrelatedEvent()'))], data: '0x' },
    { topics: ownershipTopic('OwnershipTransferred', owner, nextOwner), data: '0x' },
  ];
}

const usage = [
  'Usage: node examples/decode-ownership-events.cjs [logs.json | -h | --help]',
  '',
  'Without arguments, decodes a sample ownership handover log sequence.',
  'With a JSON file containing an array of EVM logs, prints the decoded',
  'OwnershipTransferStarted / OwnershipTransferred timeline as JSON.',
].join('\n');

function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || (argv.length === 1 && argv[0].startsWith('-'))) {
    console.error(usage);
    return 2;
  }

  let logs;
  if (argv.length === 0) {
    logs = sampleLogs();
  } else {
    try {
      logs = JSON.parse(readFileSync(argv[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read logs: ${error.message}`);
      return 2;
    }
  }

  try {
    console.log(JSON.stringify(decodeOwnershipEvents(logs), null, 2));
    return 0;
  } catch (error) {
    console.error(`Unable to decode ownership events: ${error.message}`);
    return 2;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { OWNERSHIP_EVENT_ABI, decodeOwnershipEvents };
