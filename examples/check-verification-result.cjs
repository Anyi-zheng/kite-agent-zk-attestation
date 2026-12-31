#!/usr/bin/env node
/**
 * Checks that a serialized AttestationVerificationResult follows the relay
 * result metadata contract: schema rejections use zero sentinels, while later
 * rejections and accepted results keep the submitted proof identity.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/check-verification-result.cjs [result.json | -h | --help]
 */
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-verification-result.cjs [result.json | -h | --help]',
  '',
  'Without arguments, runs sample accepted, replay-rejected, and schema-rejected',
  'results from the local relay and checks their invariants. With a JSON file,',
  'accepts one result object or an array of results; epoch may be a canonical',
  'non-negative decimal string or a non-negative safe integer.',
  'Exits 1 when a result is inconsistent and 2 for invalid arguments or JSON.',
].join('\n');

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const ZERO_HASH = `0x${'0'.repeat(64)}`;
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

function checkVerificationResult(result) {
  if (!isPlainObject(result)) {
    throw new TypeError('verification result must be a plain object');
  }
  const { valid, attestationDigest, epoch, agentId, rejectionReason } = result;
  if (typeof valid !== 'boolean') {
    throw new TypeError('valid must be a boolean');
  }
  if (typeof attestationDigest !== 'string' || !BYTES32.test(attestationDigest)) {
    throw new TypeError('attestationDigest must be a 32-byte hex string');
  }
  if (typeof agentId !== 'string' || !BYTES32.test(agentId)) {
    throw new TypeError('agentId must be a 32-byte hex string');
  }
  const parsedEpoch = parseEpoch(epoch, 'epoch');
  if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.trim() === '')) {
    throw new TypeError('rejectionReason must be a non-empty string when present');
  }
  if (valid && rejectionReason !== undefined) {
    throw new Error('accepted result must not include a rejectionReason');
  }
  if (!valid && rejectionReason === undefined) {
    throw new Error('rejected result must include a rejectionReason');
  }

  const schemaRejection = typeof rejectionReason === 'string' && rejectionReason.startsWith('Schema validation failed:');
  if (schemaRejection) {
    if (attestationDigest.toLowerCase() !== ZERO_HASH) {
      throw new Error('schema rejection must use the zero attestationDigest sentinel');
    }
    if (agentId.toLowerCase() !== ZERO_HASH) {
      throw new Error('schema rejection must use the zero agentId sentinel');
    }
    if (parsedEpoch !== 0n) {
      throw new Error('schema rejection must use epoch 0');
    }
  } else {
    if (agentId.toLowerCase() === ZERO_HASH) {
      throw new Error('non-schema result must not use the zero agentId sentinel');
    }
    if (parsedEpoch < 1n) {
      throw new Error('non-schema result must carry a positive epoch');
    }
  }

  return {
    consistent: true,
    valid,
    schemaRejection,
    sentinelIdentity: schemaRejection,
    epoch: parsedEpoch.toString(),
  };
}

async function sampleResults() {
  const { KiteZKAttestationRelay } = require('../dist/index.js');
  const relay = new KiteZKAttestationRelay(undefined, () => true);
  const proof = {
    agentId: `0x${'ab'.repeat(32)}`,
    stateHash: `0x${'11'.repeat(32)}`,
    computationEpoch: 1n,
    x402ReceiptHash: `0x${'22'.repeat(32)}`,
    zkProof: '0x1234',
  };
  const malformed = await relay.verifyAttestationProof({ agentId: 'not-hex' });
  const accepted = await relay.verifyAttestationProof(proof);
  const replay = await relay.verifyAttestationProof(proof);
  return [accepted, replay, malformed].map((result) => ({
    valid: result.valid,
    attestationDigest: result.attestationDigest,
    epoch: result.epoch.toString(),
    agentId: result.agentId,
    ...(result.rejectionReason === undefined ? {} : { rejectionReason: result.rejectionReason }),
  }));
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

  let rawResults;
  if (args.length === 0) {
    rawResults = await sampleResults();
  } else {
    try {
      const parsed = JSON.parse(readFileSync(args[0], 'utf8'));
      rawResults = Array.isArray(parsed) ? parsed : [parsed];
    } catch (error) {
      console.error(`Unable to read verification result: ${error.message}`);
      return 2;
    }
  }

  const results = [];
  try {
    for (const result of rawResults) {
      results.push(checkVerificationResult(result));
    }
  } catch (error) {
    console.error(`Inconsistent verification result: ${error.message}`);
    return 1;
  }

  console.log(JSON.stringify({ checked: results.length, results }, null, 2));
  return 0;
}

main().then((code) => {
  process.exitCode = code;
});
