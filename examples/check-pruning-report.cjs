#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-pruning-report.cjs [report.json | -h | --help]',
  '',
  'Without arguments, validates a sample pruning report.',
  'With a JSON file saved from previewPrune, checks its counts, invariants and',
  'decimal-string epochs. Exits 1 when the report is inconsistent.',
].join('\n');

const MAX_UINT256 = 2n ** 256n - 1n;
const HEX_IDENTIFIER = /^0x(?:[0-9a-fA-F]{2})+$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]*$/;

function checkPruningReport(report) {
  if (typeof report !== 'object' || report === null || Array.isArray(report)) {
    throw new Error('report must be a JSON object');
  }
  for (const field of ['scannedCount', 'prunedCount', 'retainedCount']) {
    const value = report[field];
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${field} must be a non-negative safe integer`);
    }
  }
  if (!Array.isArray(report.prunedEpochs)) {
    throw new Error('prunedEpochs must be an array');
  }
  if (report.prunedCount !== report.prunedEpochs.length) {
    throw new Error('prunedCount must equal the number of prunedEpochs entries');
  }
  if (report.scannedCount !== report.prunedCount + report.retainedCount) {
    throw new Error('scannedCount must equal prunedCount + retainedCount');
  }
  for (const entry of report.prunedEpochs) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error('each prunedEpochs entry must be an object');
    }
    if (typeof entry.agentId !== 'string' || !HEX_IDENTIFIER.test(entry.agentId)) {
      throw new Error('prunedEpochs agentId must be a whole-byte hex string');
    }
    if (typeof entry.epoch !== 'string' || !POSITIVE_DECIMAL.test(entry.epoch)) {
      throw new Error('prunedEpochs epoch must be a canonical positive decimal string');
    }
    if (BigInt(entry.epoch) > MAX_UINT256) {
      throw new Error('prunedEpochs epoch must fit in uint256');
    }
  }
  return report;
}

const sample = {
  scannedCount: 2,
  prunedCount: 1,
  retainedCount: 1,
  prunedEpochs: [
    { agentId: '0x' + '11'.repeat(32), epoch: '9007199254740993' },
  ],
};

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let report = sample;
  if (args.length === 1) {
    try {
      report = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read pruning report: ${error.message}`);
      process.exitCode = 2;
      report = undefined;
    }
  }
  if (report !== undefined) {
    try {
      checkPruningReport(report);
      console.log(`Pruning report is consistent: ${report.prunedCount} of ${report.scannedCount} entries pruned.`);
    } catch (error) {
      console.error(`Pruning report check failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
