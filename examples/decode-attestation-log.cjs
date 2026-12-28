#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const {
  decodeEventLog,
  encodeAbiParameters,
  encodeEventTopics,
  parseAbi,
} = require('viem');

const ATTESTATION_ANCHORED_EVENT = parseAbi([
  'event AttestationAnchored(bytes32 indexed attestationHash, bytes32 indexed agentId, bytes32 stateHash, uint256 computationEpoch, address indexed attestor, bytes32 x402ReceiptHash)',
])[0];

const usage = [
  'Usage: node examples/decode-attestation-log.cjs [log.json | -h | --help]',
  '',
  'Without arguments, decodes a deterministic sample AttestationAnchored log.',
  'With a JSON file, expects an object with "topics" and "data" fields from an',
  'eth_getLogs or eth_getTransactionReceipt result and prints its decoded fields.',
].join('\n');

function decodeAttestationLog(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError('log must be an object');
  }
  const { topics, data } = raw;
  if (!Array.isArray(topics) || !topics.every(
    (topic) => typeof topic === 'string' && /^0x[0-9a-fA-F]+$/.test(topic),
  )) {
    throw new TypeError('log.topics must be an array of hex strings');
  }
  if (typeof data !== 'string' || !/^0x[0-9a-fA-F]*$/.test(data)) {
    throw new TypeError('log.data must be a hex string');
  }
  const decoded = decodeEventLog({
    abi: [ATTESTATION_ANCHORED_EVENT],
    eventName: 'AttestationAnchored',
    topics,
    data,
    strict: true,
  });
  const {
    attestationHash,
    agentId,
    stateHash,
    computationEpoch,
    attestor,
    x402ReceiptHash,
  } = decoded.args;
  return {
    event: decoded.eventName,
    attestationHash,
    agentId,
    stateHash,
    computationEpoch: computationEpoch.toString(10),
    attestor,
    x402ReceiptHash,
  };
}

function createSampleLog() {
  const attestationHash = '0x' + 'aa'.repeat(32);
  const agentId = '0x' + '11'.repeat(32);
  const stateHash = '0x' + '22'.repeat(32);
  const x402ReceiptHash = '0x' + '44'.repeat(32);
  const attestor = '0x' + '33'.repeat(20);
  const computationEpoch = 42n;
  const topics = encodeEventTopics({
    abi: [ATTESTATION_ANCHORED_EVENT],
    eventName: 'AttestationAnchored',
    args: { attestationHash, agentId, attestor },
  });
  const data = encodeAbiParameters(
    ATTESTATION_ANCHORED_EVENT.inputs.filter((input) => !input.indexed),
    [stateHash, computationEpoch, x402ReceiptHash],
  );
  return { topics, data };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
  } else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    let input = createSampleLog();
    if (args.length === 1) {
      try {
        input = JSON.parse(readFileSync(args[0], 'utf8'));
      } catch (error) {
        console.error(`Unable to read log: ${error.message}`);
        process.exitCode = 2;
        input = undefined;
      }
    }
    if (input !== undefined) {
      try {
        console.log(JSON.stringify(decodeAttestationLog(input), null, 2));
      } catch (error) {
        console.error(`Invalid attestation log: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      }
    }
  }
}

module.exports = { decodeAttestationLog };
