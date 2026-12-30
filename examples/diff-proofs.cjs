#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/diff-proofs.cjs <before.json> <after.json>',
  '       node examples/diff-proofs.cjs -h | --help',
  '',
  'Validates two execution proof JSON files and reports which fields changed,',
  'each proof\'s attestation digest, and whether the digest changed.',
  'computationEpoch may be a positive decimal string (as produced by',
  'serializeAgentExecutionProof) or a positive safe integer.',
  'Timestamps are compared as metadata but do not affect the digest.',
].join('\n');

const PROOF_FIELDS = [
  'agentId',
  'stateHash',
  'computationEpoch',
  'x402ReceiptHash',
  'zkProof',
  'timestamp',
];
const HEX_FIELDS = new Set(['agentId', 'stateHash', 'x402ReceiptHash', 'zkProof']);

function parseEpochValue(value, label) {
  if (typeof value === 'string') {
    if (!/^[1-9][0-9]*$/.test(value)) {
      throw new TypeError(
        `${label}.computationEpoch must be a canonical positive decimal string or positive safe integer`
      );
    }
    return BigInt(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new TypeError(
        `${label}.computationEpoch must be a canonical positive decimal string or positive safe integer`
      );
    }
    return BigInt(value);
  }
  throw new TypeError(
    `${label}.computationEpoch must be a canonical positive decimal string or positive safe integer`
  );
}

function parseProofDocument(document, label = 'proof') {
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    throw new TypeError(`${label} must be a JSON object`);
  }
  const normalized = {
    agentId: document.agentId,
    stateHash: document.stateHash,
    computationEpoch: parseEpochValue(document.computationEpoch, label),
    x402ReceiptHash: document.x402ReceiptHash,
    zkProof: document.zkProof,
  };
  if (document.timestamp !== undefined) {
    normalized.timestamp = document.timestamp;
  }
  // Load the built package lazily so --help works before `npm run build`.
  const { AgentExecutionProofSchema } = require('../dist/index.js');
  const result = AgentExecutionProofSchema.safeParse(normalized);
  if (!result.success) {
    const detail = result.error.issues
      .map(({ path, message }) => {
        const field = path.join('.') || label;
        return message.startsWith(`${field} `) ? message : `${field}: ${message}`;
      })
      .join('; ');
    throw new Error(`Invalid ${label}: ${detail}`);
  }
  return result.data;
}

function comparableValue(field, value) {
  if (HEX_FIELDS.has(field)) return value.toLowerCase();
  return value;
}

function diffProofs(beforeDocument, afterDocument) {
  const before = parseProofDocument(beforeDocument, 'before');
  const after = parseProofDocument(afterDocument, 'after');
  const { KiteZKAttestationRelay } = require('../dist/index.js');
  const relay = new KiteZKAttestationRelay();

  const changedFields = [];
  for (const field of PROOF_FIELDS) {
    const beforeValue = before[field];
    const afterValue = after[field];
    if (beforeValue === undefined && afterValue === undefined) continue;
    if (
      beforeValue === undefined ||
      afterValue === undefined ||
      comparableValue(field, beforeValue) !== comparableValue(field, afterValue)
    ) {
      changedFields.push(field);
    }
  }

  const digestBefore = relay.computeAttestationDigest(before);
  const digestAfter = relay.computeAttestationDigest(after);
  const digestChanged = digestBefore.toLowerCase() !== digestAfter.toLowerCase();

  return {
    identical: changedFields.length === 0,
    changedFields,
    timestampOnlyChange: changedFields.length > 0 && changedFields.every(field => field === 'timestamp'),
    digestBefore,
    digestAfter,
    digestChanged,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
  } else if (args.length !== 2 || args.some(arg => arg.startsWith('-'))) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    try {
      const readJson = (filePath, label) => {
        let text;
        try {
          text = readFileSync(filePath, 'utf8');
        } catch (error) {
          throw new Error(`Unable to read ${label} file: ${error.message}`);
        }
        try {
          return JSON.parse(text);
        } catch (error) {
          throw new TypeError(`Invalid JSON in ${label} file: ${error.message}`);
        }
      };
      const before = readJson(args[0], 'before');
      const after = readJson(args[1], 'after');
      console.log(JSON.stringify(diffProofs(before, after), null, 2));
    } catch (error) {
      console.error(`Unable to diff proofs: ${error.message}`);
      process.exitCode = 2;
    }
  }
}

module.exports = { diffProofs, parseProofDocument, parseEpochValue };
