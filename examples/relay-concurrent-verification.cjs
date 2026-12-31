#!/usr/bin/env node

const usage = [
  'Usage: node examples/relay-concurrent-verification.cjs [-h | --help]',
  '',
  'Runs a deterministic local KiteZKAttestationRelay concurrency demo.',
  'It starts overlapping verifications for the same agent and another agent,',
  'resolves them out of order, and prints a JSON report. No RPC or proof',
  'system is used.',
].join('\n');

function digest(byte) {
  return `0x${byte.repeat(32)}`;
}

function proofFor(agentId, computationEpoch) {
  return {
    agentId,
    stateHash: digest('22'),
    computationEpoch,
    x402ReceiptHash: digest('33'),
    zkProof: '0x1234',
  };
}

function gate() {
  let release;
  const promise = new Promise((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function decimalOrNull(value) {
  return value === null ? null : value.toString();
}

function summarize(name, result) {
  const summary = {
    name,
    valid: result.valid,
    agentId: result.agentId,
    epoch: result.epoch.toString(),
    attestationDigest: result.attestationDigest,
  };
  if (result.rejectionReason !== undefined) {
    summary.rejectionReason = result.rejectionReason;
  }
  return summary;
}

async function runDemo() {
  const { KiteZKAttestationRelay } = require('../dist/index.js');
  const agentA = digest('aa');
  const agentB = digest('bb');
  const gates = new Map([
    [`${agentA}:2`, gate()],
    [`${agentA}:5`, gate()],
    [`${agentB}:3`, gate()],
  ]);
  const verifierEntries = [];

  const relay = new KiteZKAttestationRelay(undefined, async (candidate) => {
    const agentId = candidate.agentId.toLowerCase();
    verifierEntries.push({ agentId, epoch: candidate.computationEpoch });
    await gates.get(`${agentId}:${candidate.computationEpoch}`).promise;
    return true;
  });

  const pendingA2 = relay.verifyAttestationProof(proofFor(agentA, 2n));
  const pendingA5 = relay.verifyAttestationProof(proofFor(agentA, 5n));
  const pendingB3 = relay.verifyAttestationProof(proofFor(agentB, 3n));

  // All three verifier calls have started, but none has returned yet.
  const pending = {
    verifierEntered: verifierEntries.length,
    knownAgentCount: relay.knownAgentCount(),
  };

  gates.get(`${agentA}:5`).release();
  const higher = await pendingA5;
  gates.get(`${agentB}:3`).release();
  const other = await pendingB3;
  gates.get(`${agentA}:2`).release();
  const lower = await pendingA2;

  return {
    pending,
    events: [
      summarize('sameAgentHigherEpochAccepted', higher),
      summarize('otherAgentAcceptedWhileLowerEpochPending', other),
      summarize('sameAgentLateLowerEpochRejected', lower),
    ],
    cache: {
      knownAgentCount: relay.knownAgentCount(),
      agentALastAcceptedEpoch: decimalOrNull(relay.lastAcceptedEpoch(agentA)),
      agentBLastAcceptedEpoch: decimalOrNull(relay.lastAcceptedEpoch(agentB)),
    },
    verifierEntryOrder: verifierEntries.map((entry) => ({
      agentId: entry.agentId,
      epoch: entry.epoch.toString(),
    })),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  runDemo()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((error) => {
      console.error(error?.message ?? String(error));
      process.exitCode = 1;
    });
}
