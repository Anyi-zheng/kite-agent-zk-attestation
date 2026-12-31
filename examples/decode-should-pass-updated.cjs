#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { decodeEventLog, keccak256, parseAbi, toHex } = require('viem');

const SHOULD_PASS_UPDATED_ABI = parseAbi([
  'event ShouldPassUpdated(bool shouldPass)',
]);
const SHOULD_PASS_UPDATED_TOPIC = keccak256(toHex('ShouldPassUpdated(bool)'));

const usage = [
  'Usage: node examples/decode-should-pass-updated.cjs [log.json | -h | --help]',
  '',
  'Without arguments, decodes a sample ShouldPassUpdated(bool) log.',
  'With a JSON file containing {"topics":[...],"data":"0x..."}, decodes a',
  'MockGroth16Verifier event and exits 1 when the log does not match.',
].join('\n');

function decodeShouldPassUpdated(log) {
  if (typeof log !== 'object' || log === null || Array.isArray(log)) {
    throw new TypeError('log must be an object with topics and data');
  }
  const { topics, data } = log;
  if (
    !Array.isArray(topics) ||
    topics.length !== 1 ||
    typeof topics[0] !== 'string' ||
    topics[0].toLowerCase() !== SHOULD_PASS_UPDATED_TOPIC.toLowerCase()
  ) {
    throw new Error('log is not a ShouldPassUpdated event');
  }
  const decoded = decodeEventLog({
    abi: SHOULD_PASS_UPDATED_ABI,
    eventName: 'ShouldPassUpdated',
    topics,
    data,
  });
  if (typeof decoded.args?.shouldPass !== 'boolean') {
    throw new Error('log does not contain a boolean shouldPass value');
  }
  return { shouldPass: decoded.args.shouldPass };
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || argv[0]?.startsWith('-')) {
    console.error(usage);
    return 2;
  }
  if (argv.length === 0) {
    const sample = {
      topics: [SHOULD_PASS_UPDATED_TOPIC],
      data: `0x${'0'.repeat(63)}1`,
    };
    console.log(JSON.stringify(decodeShouldPassUpdated(sample)));
    return 0;
  }
  let log;
  try {
    log = JSON.parse(readFileSync(argv[0], 'utf8'));
  } catch (error) {
    console.error(`Unable to read log: ${error.message}`);
    return 2;
  }
  try {
    console.log(JSON.stringify(decodeShouldPassUpdated(log)));
    return 0;
  } catch (error) {
    console.error(`Unable to decode ShouldPassUpdated log: ${error.message}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  SHOULD_PASS_UPDATED_TOPIC,
  decodeShouldPassUpdated,
  main,
};
