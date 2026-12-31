#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/compare-pruning-reports.cjs [before.json after.json | -h | --help]',
  '',
  'Compares two previewPrune reports saved with decimal-string epochs.',
  'Without arguments, compares two sample previews from an in-memory archive.',
].join('\n');

const HEX_ID = /^0x(?:[0-9a-fA-F]{2})+$/;
const EPOCH_DECIMAL = /^[1-9][0-9]{0,77}$/;
const MAX_UINT256 = 2n ** 256n - 1n;

function validateCount(value, field, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} ${field} must be a non-negative safe integer`);
  }
}

function parseReport(raw, name) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${name} report must be an object`);
  }
  const { scannedCount, prunedCount, retainedCount, prunedEpochs } = raw;
  validateCount(scannedCount, 'scannedCount', name);
  validateCount(prunedCount, 'prunedCount', name);
  validateCount(retainedCount, 'retainedCount', name);
  if (!Array.isArray(prunedEpochs)) {
    throw new Error(`${name} prunedEpochs must be an array`);
  }
  if (prunedCount !== prunedEpochs.length) {
    throw new Error(`${name} prunedCount does not match prunedEpochs length`);
  }
  if (scannedCount !== prunedCount + retainedCount) {
    throw new Error(`${name} scannedCount does not equal prunedCount + retainedCount`);
  }
  const entries = prunedEpochs.map((entry, index) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`${name} prunedEpochs[${index}] must be an object`);
    }
    const { agentId, epoch } = entry;
    if (typeof agentId !== 'string' || !HEX_ID.test(agentId)) {
      throw new Error(`${name} prunedEpochs[${index}].agentId must be a hex string`);
    }
    if (typeof epoch !== 'string' || !EPOCH_DECIMAL.test(epoch) || BigInt(epoch) > MAX_UINT256) {
      throw new Error(`${name} prunedEpochs[${index}].epoch must be a positive uint256 decimal string`);
    }
    return { agentId, epoch };
  });
  return { scannedCount, prunedCount, retainedCount, entries };
}

function summarize(report) {
  return {
    scannedCount: report.scannedCount,
    prunedCount: report.prunedCount,
    retainedCount: report.retainedCount,
  };
}

function compareEntries(before, after) {
  const beforeEachKey = (entry) => `${entry.agentId.toLowerCase()}:${entry.epoch}`;
  const remainingBefore = new Map();
  for (const entry of before) {
    const key = beforeEachKey(entry);
    remainingBefore.set(key, (remainingBefore.get(key) ?? 0) + 1);
  }
  const added = [];
  for (const entry of after) {
    const key = beforeEachKey(entry);
    const remaining = remainingBefore.get(key) ?? 0;
    if (remaining > 0) remainingBefore.set(key, remaining - 1);
    else added.push(entry);
  }

  const remainingAfter = new Map();
  for (const entry of after) {
    const key = beforeEachKey(entry);
    remainingAfter.set(key, (remainingAfter.get(key) ?? 0) + 1);
  }
  const removed = [];
  for (const entry of before) {
    const key = beforeEachKey(entry);
    const remaining = remainingAfter.get(key) ?? 0;
    if (remaining > 0) remainingAfter.set(key, remaining - 1);
    else removed.push(entry);
  }
  return { added, removed };
}

function compareReports(beforeRaw, afterRaw) {
  const before = parseReport(beforeRaw, 'before');
  const after = parseReport(afterRaw, 'after');
  return {
    before: summarize(before),
    after: summarize(after),
    ...compareEntries(before.entries, after.entries),
  };
}

function sampleReports() {
  const { AttestationPrunerDaemon } = require('../dist/index.js');
  const archive = new AttestationPrunerDaemon();
  const agentA = '0x' + '11'.repeat(32);
  const agentB = '0x' + '22'.repeat(32);
  const now = Date.now();
  for (const epoch of [1n, 2n]) {
    archive.recordAttestation({
      agentId: agentA,
      epoch,
      anchoredTimestamp: now,
      attestationDigest: '0x' + epoch.toString(16).padStart(64, '0'),
    });
  }
  archive.recordAttestation({
    agentId: agentB,
    epoch: 1n,
    anchoredTimestamp: now,
    attestationDigest: '0x' + '33'.repeat(32),
  });
  const toJson = (report) =>
    JSON.parse(JSON.stringify(report, (_, value) => (typeof value === 'bigint' ? value.toString() : value)));
  return {
    before: toJson(archive.previewPrune({ targetAgentIds: [agentA], retentionEpochThreshold: 2n })),
    after: toJson(archive.previewPrune({ targetAgentIds: [agentA, agentB], retentionEpochThreshold: 2n })),
  };
}

const args = process.argv.slice(2);
let output;
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
  process.exit(0);
} else if (args.length === 0) {
  const sample = sampleReports();
  output = compareReports(sample.before, sample.after);
} else if (args.length === 2 && !args.some((arg) => arg === '' || arg.startsWith('-'))) {
  let beforeRaw;
  let afterRaw;
  try {
    beforeRaw = JSON.parse(readFileSync(args[0], 'utf8'));
    afterRaw = JSON.parse(readFileSync(args[1], 'utf8'));
  } catch (error) {
    console.error(`Unable to read pruning report: ${error.message}`);
    process.exit(2);
  }
  try {
    output = compareReports(beforeRaw, afterRaw);
  } catch (error) {
    console.error(`Invalid pruning report: ${error.message}`);
    process.exit(1);
  }
} else {
  console.error(usage);
  process.exit(2);
}

console.log(JSON.stringify(output, null, 2));
