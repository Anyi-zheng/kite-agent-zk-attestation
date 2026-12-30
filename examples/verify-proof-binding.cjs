#!/usr/bin/env node
/**
 * Offline demo: a relay verifier must bind the proof to the exact four public
 * inputs computed by the relay and return literal true. Requires `npm run build`.
 *
 * Usage:
 *   node examples/verify-proof-binding.cjs [-h | --help]
 */
const usage = [
  'Usage: node examples/verify-proof-binding.cjs [-h | --help]',
  '',
  'Without arguments, runs an offline relay verification demo showing that a',
  'verifier must bind the proof to its four public inputs and return literal true.',
].join('\n');

function loadSdk() {
  try {
    return require('../dist/index.js');
  } catch (error) {
    throw new Error(
      `Built artifacts not found in dist/. Run "npm run build" first. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}

const AGENT_ID = `0x${'11'.repeat(32)}`;
const STATE_HASH = `0x${'22'.repeat(32)}`;
const OTHER_STATE_HASH = `0x${'33'.repeat(32)}`;
const X402_RECEIPT_HASH = `0x${'44'.repeat(32)}`;
const EPOCH = 7n;
const EXPECTED_PUBLIC_INPUTS = [
  AGENT_ID,
  STATE_HASH,
  `0x${'0'.repeat(63)}7`,
  X402_RECEIPT_HASH,
];

function sampleProof(overrides = {}) {
  return {
    agentId: AGENT_ID,
    stateHash: STATE_HASH,
    computationEpoch: EPOCH,
    x402ReceiptHash: X402_RECEIPT_HASH,
    zkProof: '0xdeadbeef',
    ...overrides,
  };
}

async function runBindingDemo() {
  const { KiteZKAttestationRelay, KITE_TESTNET_CONFIG } = loadSdk();
  const expectedInputs = [...EXPECTED_PUBLIC_INPUTS];

  // A real verifier would check a SNARK against these exact public inputs.
  // This fixture verifier rejects any proof whose inputs differ from the
  // pinned values, mimicking a verifier bound to one expected attestation.
  const bindingVerifier = (proof, publicInputs) => {
    if (!Array.isArray(publicInputs) || publicInputs.length !== expectedInputs.length) return false;
    for (let index = 0; index < expectedInputs.length; index++) {
      if (publicInputs[index] !== expectedInputs[index]) return false;
    }
    return (
      proof.agentId === expectedInputs[0] &&
      proof.stateHash === expectedInputs[1] &&
      proof.computationEpoch === EPOCH &&
      proof.x402ReceiptHash === expectedInputs[3]
    );
  };

  const bindingRelay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, bindingVerifier);
  const mismatched = await bindingRelay.verifyAttestationProof(
    sampleProof({ stateHash: OTHER_STATE_HASH }),
  );
  const cacheAfterMismatch = {
    knownAgentCount: bindingRelay.knownAgentCount(),
    lastAcceptedEpoch: bindingRelay.lastAcceptedEpoch(AGENT_ID),
  };
  const accepted = await bindingRelay.verifyAttestationProof(sampleProof());
  const lastAccepted = bindingRelay.lastAcceptedEpoch(AGENT_ID);

  const nonLiteralRelay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => 'true');
  const nonLiteral = await nonLiteralRelay.verifyAttestationProof(sampleProof());

  const missingVerifierRelay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG);
  const missingVerifier = await missingVerifierRelay.verifyAttestationProof(sampleProof());

  return {
    expectedPublicInputs: expectedInputs,
    mismatchedProof: {
      valid: mismatched.valid,
      rejectionReason: mismatched.rejectionReason,
    },
    cacheAfterMismatch: {
      knownAgentCount: cacheAfterMismatch.knownAgentCount,
      lastAcceptedEpoch: cacheAfterMismatch.lastAcceptedEpoch === null
        ? null
        : cacheAfterMismatch.lastAcceptedEpoch.toString(),
    },
    acceptedProof: {
      valid: accepted.valid,
      epoch: accepted.epoch.toString(),
      attestationDigest: accepted.attestationDigest,
    },
    cacheAfterAccept: {
      knownAgentCount: bindingRelay.knownAgentCount(),
      lastAcceptedEpoch: lastAccepted === null ? null : lastAccepted.toString(),
    },
    nonLiteralTrueResult: {
      valid: nonLiteral.valid,
      rejectionReason: nonLiteral.rejectionReason,
    },
    missingVerifierResult: {
      valid: missingVerifier.valid,
      rejectionReason: missingVerifier.rejectionReason,
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.length !== 0) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  console.log(JSON.stringify(await runBindingDemo(), null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}

module.exports = {
  EXPECTED_PUBLIC_INPUTS,
  runBindingDemo,
};
