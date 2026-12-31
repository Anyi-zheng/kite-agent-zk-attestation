#!/usr/bin/env node
/**
 * Inspects the local relay epoch cache for multiple agents and shows the replay
 * window reopening after clearKnownEpochs(). No RPC calls are made.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/relay-epoch-cache.cjs [-h | --help]
 */
const { KITE_TESTNET_CONFIG, KiteZKAttestationRelay } = require('../dist/index.js');

const usage = 'Usage: node examples/relay-epoch-cache.cjs [-h | --help]';

const digest = (byte) => '0x' + byte.repeat(32);

function proofFor(agentId, computationEpoch) {
  return {
    agentId,
    stateHash: digest('bb'),
    computationEpoch,
    x402ReceiptHash: digest('cc'),
    zkProof: '0x1234567890abcdef',
  };
}

async function runDemo() {
  const agentA = digest('AA');
  const agentB = digest('bb');
  const proofA = proofFor(agentA, 3n);
  const proofB = proofFor(agentB, 5n);

  // Local fixture verifier that binds the proof to all four public inputs.
  // A production verifier must check the selected proof system instead.
  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (candidate, publicInputs) =>
    publicInputs[0] === candidate.agentId &&
    publicInputs[1] === candidate.stateHash &&
    publicInputs[2] === '0x' + candidate.computationEpoch.toString(16).padStart(64, '0') &&
    publicInputs[3] === candidate.x402ReceiptHash,
  );

  const acceptedA = await relay.verifyAttestationProof(proofA);
  const acceptedB = await relay.verifyAttestationProof(proofB);

  const knownAgents = relay.getKnownAgents();
  const epochs = Object.fromEntries(
    knownAgents.map((agentId) => [
      agentId,
      relay.lastAcceptedEpoch(agentId)?.toString(10) ?? null,
    ]),
  );

  const replayBeforeClear = await relay.verifyAttestationProof(proofA);
  relay.clearKnownEpochs();

  const knownAgentsAfterClear = relay.getKnownAgents();
  const knownAgentCountAfterClear = relay.knownAgentCount();
  const lastEpochAfterClear = relay.lastAcceptedEpoch(agentA);
  const replayAfterClear = await relay.verifyAttestationProof(proofA);

  return {
    network: KITE_TESTNET_CONFIG.name,
    accepted: [
      { agentId: agentA.toLowerCase(), valid: acceptedA.valid, epoch: acceptedA.epoch.toString(10) },
      { agentId: agentB.toLowerCase(), valid: acceptedB.valid, epoch: acceptedB.epoch.toString(10) },
    ],
    knownAgents,
    knownAgentCount: knownAgents.length,
    lastAcceptedEpochs: epochs,
    replayBeforeClear: {
      valid: replayBeforeClear.valid,
      reason: replayBeforeClear.rejectionReason,
    },
    afterClear: {
      knownAgents: knownAgentsAfterClear,
      knownAgentCount: knownAgentCountAfterClear,
      lastAcceptedEpochA: lastEpochAfterClear === null ? null : lastEpochAfterClear.toString(10),
    },
    replayAfterClear: {
      valid: replayAfterClear.valid,
      epoch: replayAfterClear.epoch.toString(10),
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
