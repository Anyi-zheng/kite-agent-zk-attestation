#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/verify-inclusion-batch.cjs [disclosures.json | -h | --help]',
  '',
  'Verifies every disclosure in a JSON batch against one trusted root:',
  '{"root":"0x...","disclosures":[{"action":"0x...","path":[...]}]}',
  'Exits 1 when any disclosure fails and 2 on invalid input or usage.',
].join('\n');

function isDigest(value) {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);
}

function verifyBatch(batch) {
  if (typeof batch !== 'object' || batch === null || Array.isArray(batch)) {
    throw new TypeError('Batch must be a JSON object');
  }
  const { root, disclosures } = batch;
  if (!isDigest(root)) {
    throw new TypeError('Batch root must be a 32-byte hex string');
  }
  if (!Array.isArray(disclosures) || disclosures.length === 0) {
    throw new TypeError('Batch disclosures must be a non-empty array');
  }
  const { verifyInclusionPath } = require('../dist/index.js');
  const results = disclosures.map((disclosure, index) => {
    if (typeof disclosure !== 'object' || disclosure === null || Array.isArray(disclosure)) {
      throw new TypeError(`Disclosure ${index} must be an object`);
    }
    const { action, path } = disclosure;
    if (!isDigest(action)) {
      throw new TypeError(`Disclosure ${index} action must be a 32-byte hex string`);
    }
    if (!Array.isArray(path)) {
      throw new TypeError(`Disclosure ${index} path must be an array`);
    }
    return { index, action, verified: verifyInclusionPath(action, path, root) };
  });
  const verifiedCount = results.filter((result) => result.verified).length;
  return { root, results, verifiedCount };
}

function sampleBatch() {
  const { AgentStateTree } = require('../dist/index.js');
  const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
  const tree = new AgentStateTree(actions);
  return {
    root: tree.getRoot(),
    disclosures: actions.map((action, index) => ({
      action,
      path: tree.getInclusionPath(index),
    })),
  };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  let batch;
  if (args.length === 0) {
    batch = sampleBatch();
  } else {
    try {
      batch = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read disclosures: ${error.message}`);
      process.exitCode = 2;
      return;
    }
  }

  let report;
  try {
    report = verifyBatch(batch);
  } catch (error) {
    console.error(`Invalid disclosures: ${error.message}`);
    process.exitCode = 2;
    return;
  }

  console.log(`Root: ${report.root}`);
  for (const result of report.results) {
    console.log(`[${result.index}] ${result.verified ? 'verified' : 'FAILED'}: ${result.action}`);
  }
  console.log(`Verified ${report.verifiedCount}/${report.results.length} disclosures`);
  if (report.verifiedCount !== report.results.length) {
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { verifyBatch, sampleBatch };
