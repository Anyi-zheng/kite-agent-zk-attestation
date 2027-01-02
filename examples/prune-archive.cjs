#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/prune-archive.cjs [archive.json | -h | --help]',
  '',
  'Without arguments, prunes a deterministic sample archive with a three-record capacity.',
  'With a JSON file, expects an object with an "entries" array of archive records',
  '(epochs as positive decimal strings) and optional "defaultMaxAgeMs",',
  '"maxRetainedCapacity", and "filter" fields. The filter may use "maxAgeMs",',
  '"retentionEpochThreshold" (decimal string), and "targetAgentIds".',
  'Prints the preview report, prune report, and remaining records as JSON.',
].join('\n');

const POSITIVE_DECIMAL = /^[1-9][0-9]*$/;

const AGENT_A = '0x' + '11'.repeat(32);
const AGENT_B = '0x' + '22'.repeat(32);
const AGENT_C = '0x' + '33'.repeat(32);

const SAMPLE_ARCHIVE = {
  defaultMaxAgeMs: 60_000,
  maxRetainedCapacity: 3,
  entries: [
    { agentId: AGENT_A, epoch: '1', anchoredTimestamp: 100, attestationDigest: '0x' + 'a1'.repeat(32) },
    { agentId: AGENT_B, epoch: '2', anchoredTimestamp: 200, attestationDigest: '0x' + 'b2'.repeat(32) },
    { agentId: AGENT_A, epoch: '3', anchoredTimestamp: 300, attestationDigest: '0x' + 'a3'.repeat(32) },
    { agentId: AGENT_C, epoch: '4', anchoredTimestamp: 50, attestationDigest: '0x' + 'c4'.repeat(32) },
  ],
  // A very large age limit keeps this sample independent of the current clock.
  filter: {
    maxAgeMs: Number.MAX_SAFE_INTEGER,
    retentionEpochThreshold: '2',
    targetAgentIds: [AGENT_A],
  },
};

function parseDecimalBigInt(value, field) {
  if (typeof value !== 'string' || !POSITIVE_DECIMAL.test(value)) {
    throw new Error(`${field} must be a positive decimal string`);
  }
  return BigInt(value);
}

function parseArchive(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError('archive must be an object');
  }
  const { defaultMaxAgeMs, maxRetainedCapacity, entries, filter = {} } = raw;
  if (!Array.isArray(entries)) {
    throw new TypeError('archive.entries must be an array');
  }
  if (typeof filter !== 'object' || filter === null || Array.isArray(filter)) {
    throw new TypeError('archive.filter must be an object');
  }

  const parsedFilter = {};
  if (filter.maxAgeMs !== undefined) parsedFilter.maxAgeMs = filter.maxAgeMs;
  if (filter.retentionEpochThreshold !== undefined) {
    parsedFilter.retentionEpochThreshold = parseDecimalBigInt(
      filter.retentionEpochThreshold,
      'archive.filter.retentionEpochThreshold'
    );
  }
  if (filter.targetAgentIds !== undefined) parsedFilter.targetAgentIds = filter.targetAgentIds;

  return {
    options: { defaultMaxAgeMs, maxRetainedCapacity },
    records: entries.map((entry, index) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        throw new TypeError(`archive.entries[${index}] must be an object`);
      }
      return {
        agentId: entry.agentId,
        epoch: parseDecimalBigInt(entry.epoch, `archive.entries[${index}].epoch`),
        anchoredTimestamp: entry.anchoredTimestamp,
        attestationDigest: entry.attestationDigest,
      };
    }),
    filter: parsedFilter,
  };
}

function pruneArchive(raw, daemonClass) {
  const parsed = parseArchive(raw);
  const { defaultMaxAgeMs, maxRetainedCapacity } = parsed.options;
  const daemon = maxRetainedCapacity === undefined
    ? new daemonClass(defaultMaxAgeMs)
    : new daemonClass(defaultMaxAgeMs, maxRetainedCapacity);
  for (const record of parsed.records) {
    daemon.recordAttestation(record);
  }
  const preview = daemon.previewPrune(parsed.filter);
  const report = daemon.prune(parsed.filter);
  return {
    preview,
    prune: report,
    retained: daemon.getRecords(),
    trackedAgents: daemon.getTrackedAgents(),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let input = SAMPLE_ARCHIVE;
  if (args.length === 1) {
    try {
      input = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read archive: ${error.message}`);
      process.exitCode = 2;
      input = undefined;
    }
  }
  if (input !== undefined) {
    try {
      const { AttestationPrunerDaemon } = require('../dist/index.js');
      const result = pruneArchive(input, AttestationPrunerDaemon);
      console.log(JSON.stringify(
        result,
        (_, value) => typeof value === 'bigint' ? value.toString() : value,
        2
      ));
    } catch (error) {
      console.error(`Unable to prune archive: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

module.exports = { pruneArchive, SAMPLE_ARCHIVE };
