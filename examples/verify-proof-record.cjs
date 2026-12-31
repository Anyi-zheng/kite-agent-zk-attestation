#!/usr/bin/env node
/**
 * Offline check that an execution proof and a decoded on-chain
 * `attestations(digest)` record describe the same anchored attestation.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/verify-proof-record.cjs [pair.json | -h | --help]
 */
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/verify-proof-record.cjs [pair.json | -h | --help]',
  '',
  'Without arguments, checks a sample proof against its matching record and a tampered copy.',
  'With a JSON file, expects {"proof":{...},"record":{...}} with an optional "attestationHash".',
  'Both proof and record store computationEpoch as a positive decimal string so uint256',
  'values survive JSON transport. Exits 1 when the record does not match the proof.',
].join('\n');

const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

const SAMPLE_PROOF = {
  agentId: `0x${'11'.repeat(32)}`,
  stateHash: `0x${'22'.repeat(32)}`,
  computationEpoch: '9007199254740993',
  x402ReceiptHash: `0x${'33'.repeat(32)}`,
  zkProof: '0xdeadbeef',
};

const SAMPLE_RECORD = {
  agentId: SAMPLE_PROOF.agentId,
  stateHash: SAMPLE_PROOF.stateHash,
  computationEpoch: SAMPLE_PROOF.computationEpoch,
  timestamp: '1700000000',
  attestor: `0x${'44'.repeat(20)}`,
  x402ReceiptHash: SAMPLE_PROOF.x402ReceiptHash,
};

function loadSdk() {
  try {
    return require('../dist/index.js');
  } catch (error) {
    throw new Error(
      `Built artifacts not found in dist/. Run "npm run build" first. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}

function parseEpoch(value, field) {
  if (typeof value !== 'string' || !POSITIVE_DECIMAL.test(value)) {
    throw new Error(`${field} must be a canonical positive decimal string`);
  }
  return BigInt(value);
}

function normalizeProof(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('proof must be an object');
  }
  const {
    agentId,
    stateHash,
    computationEpoch,
    x402ReceiptHash,
    zkProof,
    timestamp,
  } = raw;
  const proof = {
    agentId,
    stateHash,
    computationEpoch: parseEpoch(computationEpoch, 'proof.computationEpoch'),
    x402ReceiptHash,
    zkProof,
  };
  if (timestamp !== undefined) proof.timestamp = timestamp;
  return proof;
}

function normalizeRecord(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('record must be an object');
  }
  const { agentId, stateHash, computationEpoch, x402ReceiptHash } = raw;
  for (const [field, value] of [
    ['record.agentId', agentId],
    ['record.stateHash', stateHash],
    ['record.x402ReceiptHash', x402ReceiptHash],
  ]) {
    if (typeof value !== 'string' || !HEX32.test(value)) {
      throw new Error(`${field} must be a 32-byte hex string`);
    }
  }
  return {
    agentId,
    stateHash,
    computationEpoch: parseEpoch(computationEpoch, 'record.computationEpoch'),
    x402ReceiptHash,
  };
}

function verifyProofRecord(pair) {
  if (typeof pair !== 'object' || pair === null || Array.isArray(pair)) {
    throw new Error('input must be an object with proof and record fields');
  }
  const { proof: rawProof, record: rawRecord, attestationHash } = pair;
  const proof = normalizeProof(rawProof);
  const record = normalizeRecord(rawRecord);

  const { KiteZKAttestationRelay } = loadSdk();
  const relay = new KiteZKAttestationRelay();
  const digest = relay.computeAttestationDigest(proof).toLowerCase();

  for (const field of ['agentId', 'stateHash', 'x402ReceiptHash']) {
    if (proof[field].toLowerCase() !== record[field].toLowerCase()) {
      throw new Error(`record.${field} does not match proof.${field}`);
    }
  }
  if (proof.computationEpoch !== record.computationEpoch) {
    throw new Error('record.computationEpoch does not match proof.computationEpoch');
  }

  // Recompute the packed digest from the record fields alone so the record is
  // validated by the same schema/digest path as the proof.
  const recordDigest = relay.computeAttestationDigest({
    agentId: record.agentId,
    stateHash: record.stateHash,
    computationEpoch: record.computationEpoch,
    x402ReceiptHash: record.x402ReceiptHash,
    zkProof: '0x00',
  }).toLowerCase();
  if (recordDigest !== digest) {
    throw new Error('record fields do not produce the proof attestation digest');
  }

  if (attestationHash !== undefined) {
    if (typeof attestationHash !== 'string' || !HEX32.test(attestationHash)) {
      throw new Error('attestationHash must be a 32-byte hex string when provided');
    }
    if (attestationHash.toLowerCase() !== digest) {
      throw new Error('attestationHash does not match the computed attestation digest');
    }
  }

  return { attestationDigest: digest };
}

function main(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
    console.error(usage);
    return 2;
  }

  if (args.length === 0) {
    try {
      const { attestationDigest } = verifyProofRecord({
        proof: SAMPLE_PROOF,
        record: SAMPLE_RECORD,
      });
      console.log(`Proof matches anchored record: ${attestationDigest}`);
      let rejected = false;
      try {
        verifyProofRecord({
          proof: SAMPLE_PROOF,
          record: { ...SAMPLE_RECORD, stateHash: `0x${'55'.repeat(32)}` },
        });
      } catch (error) {
        rejected = true;
        console.log(`Tampered record rejected: ${error.message}`);
      }
      if (!rejected) throw new Error('Tampered record unexpectedly verified');
      return 0;
    } catch (error) {
      console.error(`Proof/record verification failed: ${error.message}`);
      return 1;
    }
  }

  let pair;
  try {
    pair = JSON.parse(readFileSync(args[0], 'utf8'));
  } catch (error) {
    console.error(`Unable to read proof/record pair: ${error.message}`);
    return 2;
  }
  try {
    const { attestationDigest } = verifyProofRecord(pair);
    console.log(`Proof matches anchored record: ${attestationDigest}`);
    return 0;
  } catch (error) {
    console.error(`Proof/record verification failed: ${error.message}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { verifyProofRecord, main };
