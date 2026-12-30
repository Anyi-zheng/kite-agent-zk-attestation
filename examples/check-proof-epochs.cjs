#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-proof-epochs.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, checks a deterministic sample batch of execution proofs.',
  'With a JSON file, expects an array of proof objects with agentId, stateHash,',
  'computationEpoch, x402ReceiptHash, zkProof and optional timestamp, then reports',
  'schema errors and per-agent epoch duplicates or rollbacks (exit code 1).',
].join('\n');

const MAX_UINT256 = (1n << 256n) - 1n;
const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const WHOLE_BYTE_HEX = /^0x(?:[0-9a-fA-F]{2})+$/;

function parseEpoch(value) {
  if (typeof value === 'bigint') {
    return value >= 1n && value <= MAX_UINT256 ? value : undefined;
  }
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? BigInt(value) : undefined;
  }
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
    const epoch = BigInt(value);
    return epoch <= MAX_UINT256 ? epoch : undefined;
  }
  return undefined;
}

function validateProof(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, issues: ['proof must be an object'] };
  }
  const issues = [];
  if (typeof raw.agentId !== 'string' || !HEX32.test(raw.agentId)) {
    issues.push('agentId must be a 32-byte hex string');
  }
  if (typeof raw.stateHash !== 'string' || !HEX32.test(raw.stateHash)) {
    issues.push('stateHash must be a 32-byte hex string');
  }
  const epoch = parseEpoch(raw.computationEpoch);
  if (epoch === undefined) {
    issues.push('computationEpoch must be a positive integer up to 2^256 - 1');
  }
  if (typeof raw.x402ReceiptHash !== 'string' || !HEX32.test(raw.x402ReceiptHash)) {
    issues.push('x402ReceiptHash must be a 32-byte hex string');
  }
  if (typeof raw.zkProof !== 'string' || !WHOLE_BYTE_HEX.test(raw.zkProof)) {
    issues.push('zkProof must be a non-empty whole-byte hex string');
  }
  if (raw.timestamp !== undefined &&
      (!Number.isSafeInteger(raw.timestamp) || raw.timestamp <= 0)) {
    issues.push('timestamp must be a positive safe integer when provided');
  }
  if (issues.length) return { ok: false, issues };
  return { ok: true, epoch };
}

function analyzeProofs(input) {
  if (!Array.isArray(input)) {
    throw new TypeError('proofs must be an array');
  }
  const issues = [];
  const states = new Map();
  for (let index = 0; index < input.length; index++) {
    const raw = input[index];
    const checked = validateProof(raw);
    if (!checked.ok) {
      issues.push({ index, reason: checked.issues.join(', ') });
      continue;
    }
    const agentKey = raw.agentId.toLowerCase();
    const state = states.get(agentKey);
    if (!state) {
      states.set(agentKey, {
        agentId: agentKey,
        count: 1,
        firstEpoch: checked.epoch,
        lastEpoch: checked.epoch,
      });
      continue;
    }
    state.count++;
    if (checked.epoch <= state.lastEpoch) {
      const kind = checked.epoch === state.lastEpoch ? 'Duplicate' : 'Out-of-order';
      issues.push({
        index,
        agentId: agentKey,
        epoch: checked.epoch.toString(),
        previousEpoch: state.lastEpoch.toString(),
        reason: `${kind} epoch ${checked.epoch} for agent ${agentKey} (previous epoch ${state.lastEpoch})`,
      });
    } else {
      state.lastEpoch = checked.epoch;
    }
  }
  const agents = [...states.values()]
    .sort((a, b) => (a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0))
    .map((state) => ({
      agentId: state.agentId,
      count: state.count,
      firstEpoch: state.firstEpoch.toString(),
      lastEpoch: state.lastEpoch.toString(),
    }));
  return { valid: issues.length === 0, proofCount: input.length, agents, issues };
}

function sampleProofs() {
  const agentA = `0x${'11'.repeat(32)}`;
  const agentB = `0x${'22'.repeat(32)}`;
  const base = {
    stateHash: `0x${'aa'.repeat(32)}`,
    x402ReceiptHash: `0x${'bb'.repeat(32)}`,
    zkProof: '0x1234',
  };
  return [
    { agentId: agentA, computationEpoch: '1', ...base },
    { agentId: agentA, computationEpoch: '2', ...base },
    { agentId: agentB, computationEpoch: '10', ...base, timestamp: 1700000000 },
  ];
}

function main(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (args.length > 1 || args[0] === '' || (args[0] !== undefined && args[0].startsWith('-'))) {
    console.error(usage);
    return 2;
  }
  let input;
  if (args.length === 0) {
    input = sampleProofs();
  } else {
    try {
      input = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proofs file: ${error.message}`);
      return 2;
    }
  }
  let report;
  try {
    report = analyzeProofs(input);
  } catch (error) {
    console.error(`Invalid proofs file: ${error.message}`);
    return 2;
  }
  console.log(JSON.stringify(report, null, 2));
  return report.valid ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { analyzeProofs, parseEpoch, validateProof, sampleProofs, usage };
