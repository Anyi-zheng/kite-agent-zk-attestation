#!/usr/bin/env node
/**
 * Shows how forgetAgent(agentId) selectively clears one agent from the local
 * relay epoch cache while other agents keep their replay protection. No RPC
 * calls are made. Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/relay-forget-agent.cjs [-h | --help]
 */
const { KITE_TESTNET_CONFIG, KiteZKAttestationRelay } = require('../dist/index.js');

const usage = 'Usage: node examples/relay-forget-agent.cjs [-h | --help]';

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
  const replayBeforeForget = await relay.verifyAttestationProof(proofA);

  const forgotA = relay.forgetAgent(agentA);
  const forgotAAgain = relay.forgetAgent(agentA);

  const knownAgentsAfterForget = relay.getKnownAgents();
  const knownAgentCountAfterForget = relay.knownAgentCount();
  const lastEpochAAfterForget = relay.lastAcceptedEpoch(agentA);
  const lastEpochBAfterForget = relay.lastAcceptedEpoch(agentB);

  const replayAAfterForget = await relay.verifyAttestationProof(proofA);
  const replayBAfterForget = await relay.verifyAttestationProof(proofB);

  return {
    network: KITE_TESTNET_CONFIG.name,
    accepted: [
      { agentId: agentA.toLowerCase(), valid: acceptedA.valid, epoch: acceptedA.epoch.toString(10) },
      { agentId: agentB.toLowerCase(), valid: acceptedB.valid, epoch: acceptedB.epoch.toString(10) },
    ],
    replayBeforeForget: {
      valid: replayBeforeForget.valid,
      reason: replayBeforeForget.rejectionReason,
    },
    forgotA,
    forgotAAgain,
    afterForget: {
      knownAgents: knownAgentsAfterForget,
      knownAgentCount: knownAgentCountAfterForget,
      lastAcceptedEpochA: lastEpochAAfterForget === null ? null : lastEpochAAfterForget.toString(10),
      lastAcceptedEpochB: lastEpochBAfterForget === null ? null : lastEpochBAfterForget.toString(10),
    },
    replayAAfterForget: {
      valid: replayAAfterForget.valid,
      epoch: replayAAfterForget.epoch.toString(10),
    },
    replayBAfterForget: {
      valid: replayBAfterForget.valid,
      reason: replayBAfterForget.rejectionReason,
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
