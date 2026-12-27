#!/usr/bin/env node
/**
 * Demonstrates local relay verification, replay rejection and the reopened
 * epoch window after forgetAgent(). No RPC calls are made.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/verify-attestation.cjs [-h | --help]
 */
const { KITE_TESTNET_CONFIG, KiteZKAttestationRelay } = require('../dist/index.js');

const action = (byte) => '0x' + byte.repeat(32);
const usage = 'Usage: node examples/verify-attestation.cjs [-h | --help]';

async function runDemo() {
  const agentId = action('aa');
  const proof = {
    agentId,
    stateHash: action('bb'),
    computationEpoch: 1n,
    x402ReceiptHash: action('cc'),
    zkProof: '0x1234567890abcdef',
  };

  // Local fixture verifier that binds the proof to all four public inputs.
  // A production verifier must check the selected proof system instead.
  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (candidate, publicInputs) =>
    publicInputs[0] === candidate.agentId &&
    publicInputs[1] === candidate.stateHash &&
    publicInputs[2] === '0x' + candidate.computationEpoch.toString(16).padStart(64, '0') &&
    publicInputs[3] === candidate.x402ReceiptHash,
  );

  const digest = relay.computeAttestationDigest(proof);
  const publicInputs = relay.generateVerifierPublicInputs(proof);
  const accepted = await relay.verifyAttestationProof(proof);
  const replay = await relay.verifyAttestationProof(proof);
  const forgotten = relay.forgetAgent(agentId);
  const lastEpochAfterForget = relay.lastAcceptedEpoch(agentId);
  const acceptedAfterForget = await relay.verifyAttestationProof(proof);
  const malformed = await relay.verifyAttestationProof({ ...proof, agentId: '0x1234' });

  return {
    network: KITE_TESTNET_CONFIG.name,
    agentId,
    digest,
    publicInputs: {
      agentId: publicInputs[0],
      stateHash: publicInputs[1],
      computationEpoch: BigInt(publicInputs[2]).toString(10),
      x402ReceiptHash: publicInputs[3],
    },
    accepted: {
      valid: accepted.valid,
      epoch: accepted.epoch.toString(10),
    },
    replay: {
      valid: replay.valid,
      reason: replay.rejectionReason,
    },
    forgotten,
    lastAcceptedEpochAfterForget: lastEpochAfterForget === null
      ? null
      : lastEpochAfterForget.toString(10),
    acceptedAfterForget: {
      valid: acceptedAfterForget.valid,
      epoch: acceptedAfterForget.epoch.toString(10),
    },
    schemaRejection: {
      valid: malformed.valid,
      digest: malformed.attestationDigest,
      agentId: malformed.agentId,
      epoch: malformed.epoch.toString(10),
      reason: malformed.rejectionReason,
    },
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
  } else if (args.length > 0) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    runDemo()
      .then((report) => console.log(JSON.stringify(report, null, 2)))
      .catch((error) => {
        console.error(`Example failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
  }
}

module.exports = { runDemo };
