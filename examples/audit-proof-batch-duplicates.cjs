#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/audit-proof-batch-duplicates.cjs [proofs.json | -h | --help]',
  '',
  'Audits an ordered execution-proof batch before anchoring or committing it.',
  'The JSON file may be an array of proofs or an object with a "proofs" array.',
  'computationEpoch values must be canonical positive decimal strings so large',
  'uint256 epochs survive JSON transport without precision loss.',
  '',
  'Reports invalid proofs, repeated item digests (exact duplicate proofs), and',
  'repeated (agentId, computationEpoch) pairs (same-agent epoch collisions).',
  'Exit codes: 0 clean batch, 1 findings, 2 usage or read error.',
].join('\n');

function parseProofsDocument(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const proofs = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? parsed.proofs
      : undefined;
  if (!Array.isArray(proofs)) {
    throw new Error('Expected a JSON array of proofs or an object with a "proofs" array');
  }
  return proofs;
}

function auditProofBatch(proofs) {
  const { AgentExecutionProofSchema, SnarkRecursionOptimizer } = require('../dist/index.js');
  const optimizer = new SnarkRecursionOptimizer();
  const digestGroups = new Map();
  const agentEpochGroups = new Map();
  const invalid = [];
  let valid = 0;

  proofs.forEach((raw, index) => {
    try {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new TypeError('proof must be an object');
      }
      const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof, timestamp } = raw;
      if (typeof computationEpoch !== 'string' || !/^[1-9][0-9]{0,77}$/.test(computationEpoch)) {
        throw new Error('computationEpoch must be a canonical positive decimal string');
      }
      const candidate = {
        agentId,
        stateHash,
        computationEpoch: BigInt(computationEpoch),
        x402ReceiptHash,
        zkProof,
      };
      if (timestamp !== undefined) candidate.timestamp = timestamp;
      const proof = AgentExecutionProofSchema.parse(candidate);
      const digest = optimizer.commitProofs([proof]).proofDigests[0];
      valid++;

      const digestGroup = digestGroups.get(digest) ?? [];
      digestGroup.push(index);
      digestGroups.set(digest, digestGroup);

      const key = `${proof.agentId.toLowerCase()}:${proof.computationEpoch.toString(10)}`;
      const agentEpochGroup = agentEpochGroups.get(key) ?? {
        agentId: proof.agentId,
        epoch: proof.computationEpoch.toString(10),
        indices: [],
      };
      agentEpochGroup.indices.push(index);
      agentEpochGroups.set(key, agentEpochGroup);
    } catch (error) {
      invalid.push({ index, error: error instanceof Error ? error.message : String(error) });
    }
  });

  const duplicateDigests = [...digestGroups.entries()]
    .filter(([, indices]) => indices.length > 1)
    .map(([digest, indices]) => ({ digest, indices }));
  const duplicateAgentEpochs = [...agentEpochGroups.values()]
    .filter((group) => group.indices.length > 1);

  return { total: proofs.length, valid, invalid, duplicateDigests, duplicateAgentEpochs };
}

function sampleProof(epoch, stateHashByte, zkProof) {
  return {
    agentId: '0x' + 'ab'.repeat(32),
    stateHash: '0x' + stateHashByte.repeat(32),
    computationEpoch: epoch,
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof,
  };
}

function runCli(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || argv[0]?.startsWith('-') || argv[0] === '') {
    console.error(usage);
    return 2;
  }

  let proofs;
  if (argv.length === 0) {
    proofs = [
      sampleProof('1', '22', '0x1234'),
      sampleProof('2', '22', '0x5678'),
    ];
  } else {
    try {
      proofs = parseProofsDocument(readFileSync(argv[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proof batch: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }
  }

  const report = auditProofBatch(proofs);
  console.log(JSON.stringify(report, null, 2));
  const clean = report.invalid.length === 0
    && report.duplicateDigests.length === 0
    && report.duplicateAgentEpochs.length === 0;
  return clean ? 0 : 1;
}

if (require.main === module) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}

module.exports = { auditProofBatch, parseProofsDocument };
