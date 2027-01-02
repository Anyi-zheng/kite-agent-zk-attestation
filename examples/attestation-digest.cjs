#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/attestation-digest.cjs [proof.json | -h | --help]',
  '',
  'Computes the packed attestation digest and four verifier public inputs for',
  'an execution proof. The JSON proof stores computationEpoch as a positive',
  'decimal string so uint256 values survive JSON transport.',
].join('\n');

const sampleProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: '42',
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

function normalizeProof(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('proof must be a JSON object');
  }
  const { computationEpoch } = raw;
  if (typeof computationEpoch !== 'string' || !/^[1-9][0-9]{0,77}$/.test(computationEpoch)) {
    throw new Error('computationEpoch must be a canonical positive decimal string');
  }
  return { ...raw, computationEpoch: BigInt(computationEpoch) };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let rawProof = sampleProof;
  if (args.length === 1) {
    try {
      rawProof = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proof: ${error.message}`);
      process.exitCode = 2;
      rawProof = undefined;
    }
  }

  if (rawProof !== undefined) {
    try {
      const { KiteZKAttestationRelay } = require('../dist/index.js');
      const relay = new KiteZKAttestationRelay();
      const proof = normalizeProof(rawProof);
      console.log(JSON.stringify({
        attestationDigest: relay.computeAttestationDigest(proof),
        publicInputs: relay.generateVerifierPublicInputs(proof),
      }, null, 2));
    } catch (error) {
      console.error(`Invalid attestation proof: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
