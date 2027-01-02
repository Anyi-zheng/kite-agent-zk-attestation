#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-batch-summary.cjs [summary.json | -h | --help]',
  '',
  'Validates a BatchAnchorSummary produced by BatchAttestationPipeline.processBatch.',
  'Without arguments, processes a deterministic sample batch and checks its summary.',
  'Bigint epoch values in the JSON file may be decimal strings or non-negative integers.',
].join('\n');

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_KEY = /^0x[0-9a-f]{64}$/;
const DECIMAL = /^(?:0|[1-9][0-9]*)$/;
const MAX_UINT256 = 2n ** 256n - 1n;

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function parseEpoch(value, field) {
  if (typeof value === 'string') {
    if (!DECIMAL.test(value)) {
      throw new TypeError(`${field} must be a canonical non-negative decimal string`);
    }
  } else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new TypeError(`${field} must be a non-negative integer or decimal string`);
    }
  } else if (typeof value !== 'bigint' || value < 0n) {
    throw new TypeError(`${field} must be a non-negative bigint, integer, or decimal string`);
  }
  const epoch = BigInt(value);
  if (epoch > MAX_UINT256) {
    throw new TypeError(`${field} exceeds the uint256 range`);
  }
  return epoch;
}

function assertCount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${field} must be a non-negative safe integer`);
  }
}

function assertConsistent(condition, message) {
  if (!condition) {
    const error = new Error(message);
    error.code = 'INCONSISTENT_SUMMARY';
    throw error;
  }
}

function checkBatchSummary(summary) {
  if (!isPlainObject(summary)) {
    throw new TypeError('summary must be a plain object');
  }
  const { totalProcessed, acceptedCount, rejectedCount, anchoredDigests, rejections, perAgentLastAcceptedEpoch } = summary;
  assertCount(totalProcessed, 'totalProcessed');
  assertCount(acceptedCount, 'acceptedCount');
  assertCount(rejectedCount, 'rejectedCount');
  if (!Array.isArray(anchoredDigests)) {
    throw new TypeError('anchoredDigests must be an array');
  }
  if (!Array.isArray(rejections)) {
    throw new TypeError('rejections must be an array');
  }
  if (!isPlainObject(perAgentLastAcceptedEpoch)) {
    throw new TypeError('perAgentLastAcceptedEpoch must be a plain object');
  }

  assertConsistent(
    acceptedCount + rejectedCount === totalProcessed,
    `acceptedCount (${acceptedCount}) + rejectedCount (${rejectedCount}) does not equal totalProcessed (${totalProcessed})`
  );
  assertConsistent(
    anchoredDigests.length === acceptedCount,
    `anchoredDigests length (${anchoredDigests.length}) does not match acceptedCount (${acceptedCount})`
  );
  for (let i = 0; i < anchoredDigests.length; i++) {
    if (typeof anchoredDigests[i] !== 'string' || !BYTES32.test(anchoredDigests[i])) {
      throw new TypeError(`anchoredDigests[${i}] must be a 32-byte hex digest`);
    }
  }
  assertConsistent(
    rejections.length === rejectedCount,
    `rejections length (${rejections.length}) does not match rejectedCount (${rejectedCount})`
  );
  for (let i = 0; i < rejections.length; i++) {
    const rejection = rejections[i];
    if (!isPlainObject(rejection)) {
      throw new TypeError(`rejections[${i}] must be a plain object`);
    }
    if (typeof rejection.agentId !== 'string' || !BYTES32.test(rejection.agentId)) {
      throw new TypeError(`rejections[${i}].agentId must be a 32-byte hex string`);
    }
    parseEpoch(rejection.epoch, `rejections[${i}].epoch`);
    if (typeof rejection.reason !== 'string' || rejection.reason.length === 0) {
      throw new TypeError(`rejections[${i}].reason must be a non-empty string`);
    }
  }

  const agents = Object.keys(perAgentLastAcceptedEpoch);
  assertConsistent(
    agents.length <= acceptedCount,
    `perAgentLastAcceptedEpoch tracks ${agents.length} agents for ${acceptedCount} accepted proofs`
  );
  for (const agentId of agents) {
    if (!ADDRESS_KEY.test(agentId)) {
      throw new TypeError(`perAgentLastAcceptedEpoch key ${agentId} must be a lowercase 32-byte hex agentId`);
    }
    const epoch = parseEpoch(perAgentLastAcceptedEpoch[agentId], `perAgentLastAcceptedEpoch[${agentId}]`);
    assertConsistent(epoch >= 1n, `perAgentLastAcceptedEpoch[${agentId}] must be a positive accepted epoch`);
  }

  return {
    valid: true,
    totalProcessed,
    acceptedCount,
    rejectedCount,
    trackedAgents: agents.length,
  };
}

async function sampleSummary() {
  const { BatchAttestationPipeline, KiteZKAttestationRelay } = require('../dist/index.js');
  const agentId = '0x' + 'aa'.repeat(32);
  const proofAt = (computationEpoch) => ({
    agentId,
    stateHash: '0x' + '11'.repeat(32),
    computationEpoch,
    x402ReceiptHash: '0x' + '22'.repeat(32),
    zkProof: '0x1234',
  });
  const relay = new KiteZKAttestationRelay(undefined, () => true);
  return new BatchAttestationPipeline(relay).processBatch({
    proofs: [proofAt(1n), proofAt(2n), proofAt(1n)],
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (args.length > 1 || args[0]?.startsWith('-') || args[0] === '') {
    console.error(usage);
    return 2;
  }

  let summary;
  if (args.length === 0) {
    summary = await sampleSummary();
  } else {
    try {
      summary = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read summary: ${error.message}`);
      return 2;
    }
  }

  try {
    const report = checkBatchSummary(summary);
    console.log(JSON.stringify(report, null, 2));
    return 0;
  } catch (error) {
    if (error.code === 'INCONSISTENT_SUMMARY') {
      console.error(`Inconsistent batch summary: ${error.message}`);
      return 1;
    }
    console.error(`Invalid batch summary: ${error.message}`);
    return 2;
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(error.message);
    process.exitCode = 2;
  }
);
