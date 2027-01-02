#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { getAddress, keccak256, stringToHex } = require('viem');

const EVENT_SIGNATURE = 'VerifierUpdated(address,address)';
const EVENT_TOPIC = keccak256(stringToHex(EVENT_SIGNATURE));
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const PADDED_ADDRESS_PREFIX = `0x${'0'.repeat(24)}`;

const usage = [
  'Usage: node examples/decode-verifier-updated-event.cjs [log.json | -h | --help]',
  '',
  'Without arguments, decodes a sample VerifierUpdated log.',
  'With a JSON file, decodes {"topics":["0x...","0x...","0x..."],"data":"0x"}',
  'and exits 1 when the log is not a valid VerifierUpdated event.',
].join('\n');

function decodeAddressTopic(topic, label) {
  if (typeof topic !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(topic)) {
    throw new Error(`${label} topic must be a 32-byte hex value`);
  }
  const normalized = topic.toLowerCase();
  if (!normalized.startsWith(PADDED_ADDRESS_PREFIX)) {
    throw new Error(`${label} topic has non-zero padding before the address`);
  }
  const address = getAddress(`0x${normalized.slice(-40)}`);
  if (address === ZERO_ADDRESS) {
    throw new Error(`${label} topic encodes the zero address`);
  }
  return address;
}

function decodeVerifierUpdatedLog(log) {
  if (log === null || typeof log !== 'object' || Array.isArray(log)) {
    throw new Error('Event log must be a JSON object');
  }
  if (!Array.isArray(log.topics)) {
    throw new Error('Event log topics must be an array');
  }
  if (log.topics.length !== 3) {
    throw new Error(`Expected 3 topics for VerifierUpdated, received ${log.topics.length}`);
  }
  if (typeof log.topics[0] !== 'string' || log.topics[0].toLowerCase() !== EVENT_TOPIC) {
    throw new Error('Topic 0 does not match VerifierUpdated(address,address)');
  }
  if (typeof log.data !== 'string' || !/^0x[0-9a-fA-F]*$/.test(log.data) || log.data.length !== 2) {
    throw new Error('VerifierUpdated has no non-indexed data; data must be 0x');
  }
  return {
    oldVerifier: decodeAddressTopic(log.topics[1], 'oldVerifier'),
    newVerifier: decodeAddressTopic(log.topics[2], 'newVerifier'),
  };
}

function sampleLog() {
  const oldVerifier = '0x1111111111111111111111111111111111111111';
  const newVerifier = '0x2222222222222222222222222222222222222222';
  return {
    topics: [
      EVENT_TOPIC,
      `0x${oldVerifier.slice(2).padStart(64, '0')}`,
      `0x${newVerifier.slice(2).padStart(64, '0')}`,
    ],
    data: '0x',
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let log;
  let inputError = false;
  if (args.length === 0) {
    log = sampleLog();
  } else {
    try {
      log = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read event log: ${error.message}`);
      process.exitCode = 2;
      inputError = true;
    }
  }

  if (!inputError) {
    try {
      const { oldVerifier, newVerifier } = decodeVerifierUpdatedLog(log);
      console.log(`Event: ${EVENT_SIGNATURE}`);
      console.log(`oldVerifier: ${oldVerifier}`);
      console.log(`newVerifier: ${newVerifier}`);
    } catch (error) {
      console.error(`Invalid VerifierUpdated log: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
