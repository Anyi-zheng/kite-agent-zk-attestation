#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-pruning-filter.cjs [filter.json | -h | --help]',
  '',
  'Without arguments, validates a sample pruning filter with AttestationPrunerDaemon.',
  'With a JSON file, validates the filter and prints its normalized JSON form.',
  'retentionEpochThreshold must be a non-negative decimal string so bigint values',
  'survive JSON without precision loss.',
].join('\n');

const ALLOWED_FIELDS = new Set(['maxAgeMs', 'retentionEpochThreshold', 'targetAgentIds']);
const CANONICAL_DECIMAL = /^(0|[1-9][0-9]{0,77})$/;

function normalizeFilter(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('filter must be an object');
  }
  for (const key of Object.keys(input)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new Error(`Unknown filter field: ${key}`);
    }
  }
  const filter = {};
  if (Object.hasOwn(input, 'maxAgeMs')) {
    filter.maxAgeMs = input.maxAgeMs;
  }
  if (Object.hasOwn(input, 'retentionEpochThreshold')) {
    const threshold = input.retentionEpochThreshold;
    if (typeof threshold !== 'string' || !CANONICAL_DECIMAL.test(threshold)) {
      throw new Error('retentionEpochThreshold must be a non-negative decimal string');
    }
    filter.retentionEpochThreshold = BigInt(threshold);
  }
  if (Object.hasOwn(input, 'targetAgentIds')) {
    filter.targetAgentIds = input.targetAgentIds;
  }

  // Let the package validate every field with the same rules prune() uses.
  const { AttestationPrunerDaemon } = require('../dist/index.js');
  new AttestationPrunerDaemon().previewPrune(filter);

  const normalized = {};
  if (Object.hasOwn(filter, 'maxAgeMs')) {
    normalized.maxAgeMs = filter.maxAgeMs;
  }
  if (Object.hasOwn(filter, 'retentionEpochThreshold')) {
    normalized.retentionEpochThreshold = filter.retentionEpochThreshold.toString();
  }
  if (Object.hasOwn(filter, 'targetAgentIds')) {
    normalized.targetAgentIds = [...filter.targetAgentIds];
  }
  return normalized;
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let candidate;
  if (args.length === 0) {
    candidate = {
      maxAgeMs: 86_400_000,
      retentionEpochThreshold: '9007199254740993',
      targetAgentIds: ['0x' + '11'.repeat(32), '0x' + 'ab'.repeat(32)],
    };
  } else {
    try {
      candidate = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read pruning filter: ${error.message}`);
      process.exitCode = 2;
      candidate = undefined;
    }
  }
  if (candidate !== undefined) {
    try {
      console.log(JSON.stringify(normalizeFilter(candidate), null, 2));
    } catch (error) {
      console.error(`Invalid pruning filter: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
