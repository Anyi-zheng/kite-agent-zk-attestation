#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { decodeEventLog, encodeEventTopics } = require('viem');

// Emitted by KiteAgentZKAttestation.setAgentOperator when the registry owner
// registers, rotates, or clears the operator allowed to anchor an agent.
const AGENT_OPERATOR_EVENT_ABI = [
  {
    type: 'event',
    name: 'AgentOperatorUpdated',
    inputs: [
      { name: 'agentId', type: 'bytes32', indexed: true },
      { name: 'previousOperator', type: 'address', indexed: true },
      { name: 'newOperator', type: 'address', indexed: true },
    ],
  },
];

const AGENT_OPERATOR_TOPIC = encodeEventTopics({
  abi: AGENT_OPERATOR_EVENT_ABI,
  eventName: 'AgentOperatorUpdated',
})[0].toLowerCase();

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_TOPIC = /^0x0{24}[0-9a-fA-F]{40}$/;

/**
 * Decodes a single AgentOperatorUpdated log into its event name, agent ID and
 * checksummed operator addresses. Rejects unrelated or malformed logs.
 */
function decodeAgentOperatorUpdated(log) {
  if (typeof log !== 'object' || log === null || Array.isArray(log)) {
    throw new TypeError('log must be an object');
  }
  const { topics, data } = log;
  if (!Array.isArray(topics) || topics.length !== 4) {
    throw new TypeError('AgentOperatorUpdated log must have 4 topics');
  }
  for (let i = 0; i < topics.length; i++) {
    if (typeof topics[i] !== 'string' || !BYTES32.test(topics[i])) {
      throw new TypeError(`topic ${i} must be a 32-byte hex string`);
    }
  }
  if (topics[0].toLowerCase() !== AGENT_OPERATOR_TOPIC) {
    throw new TypeError('log is not an AgentOperatorUpdated event');
  }
  if (!ADDRESS_TOPIC.test(topics[2]) || !ADDRESS_TOPIC.test(topics[3])) {
    throw new TypeError('previousOperator and newOperator topics must encode 20-byte addresses');
  }
  if (data !== '0x') {
    throw new TypeError('AgentOperatorUpdated log must not contain extra data');
  }

  const decoded = decodeEventLog({
    abi: AGENT_OPERATOR_EVENT_ABI,
    eventName: 'AgentOperatorUpdated',
    topics: [
      AGENT_OPERATOR_TOPIC,
      topics[1].toLowerCase(),
      topics[2].toLowerCase(),
      topics[3].toLowerCase(),
    ],
    data: '0x',
  });
  return {
    eventName: decoded.eventName,
    agentId: decoded.args.agentId,
    previousOperator: decoded.args.previousOperator,
    newOperator: decoded.args.newOperator,
  };
}

function sampleLog() {
  const zero = '0x0000000000000000000000000000000000000000';
  const agentId = '0x' + 'ab'.repeat(32);
  const operator = '0x1234567890abcdef1234567890abcdef12345678';
  return {
    topics: encodeEventTopics({
      abi: AGENT_OPERATOR_EVENT_ABI,
      eventName: 'AgentOperatorUpdated',
      args: { agentId, previousOperator: zero, newOperator: operator },
    }),
    data: '0x',
  };
}

const usage = [
  'Usage: node examples/decode-agent-operator-event.cjs [log.json | -h | --help]',
  '',
  'Without arguments, decodes a sample AgentOperatorUpdated event emitted when',
  'the registry owner registers, rotates, or clears an agent operator.',
  'With a JSON file containing one EVM log, prints the decoded event as JSON.',
].join('\n');

function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || (argv.length === 1 && (argv[0] === '' || argv[0].startsWith('-')))) {
    console.error(usage);
    return 2;
  }

  let log;
  if (argv.length === 0) {
    log = sampleLog();
  } else {
    try {
      log = JSON.parse(readFileSync(argv[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read log: ${error.message}`);
      return 2;
    }
  }

  try {
    console.log(JSON.stringify(decodeAgentOperatorUpdated(log), null, 2));
    return 0;
  } catch (error) {
    console.error(`Unable to decode AgentOperatorUpdated event: ${error.message}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { AGENT_OPERATOR_EVENT_ABI, decodeAgentOperatorUpdated };
