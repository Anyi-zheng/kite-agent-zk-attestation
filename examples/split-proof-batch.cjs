#!/usr/bin/env node
/**
 * Splits a JSON batch of execution proofs into deterministic per-agent groups
 * and reports one ordered v1 batch commitment per agent. Requires
 * `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/split-proof-batch.cjs [proofs.json | -h | --help]
 */
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/split-proof-batch.cjs [proofs.json | -h | --help]',
  '',
  'Without arguments, splits a sample batch across two agents and prints one',
  'commitment per agent. With a JSON file, expects an array of proofs whose',
  'computationEpoch field is a canonical positive decimal string.',
  'Groups are keyed by lowercased agentId and sorted; proof order and duplicates',
  'inside each group are preserved. Exits 2 for invalid arguments or input.',
].join('\n');

const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;
const MAX_UINT256 = (1n << 256n) - 1n;

const AGENT_A = `0x${'ab'.repeat(32)}`;
const AGENT_B = `0x${'55'.repeat(32)}`;

const SAMPLE_PROOFS = [
  {
    agentId: AGENT_A,
    stateHash: `0x${'22'.repeat(32)}`,
    computationEpoch: '9007199254740993',
    x402ReceiptHash: `0x${'33'.repeat(32)}`,
    zkProof: '0xdeadbeef',
  },
  {
    agentId: AGENT_B,
    stateHash: `0x${'66'.repeat(32)}`,
    computationEpoch: '1',
    x402ReceiptHash: `0x${'77'.repeat(32)}`,
    zkProof: '0xcafe',
  },
  {
    agentId: AGENT_A.toUpperCase().replace('0X', '0x'),
    stateHash: `0x${'88'.repeat(32)}`,
    computationEpoch: '2',
    x402ReceiptHash: `0x${'99'.repeat(32)}`,
    zkProof: '0xbeef',
  },
];

function loadSdk() {
  try {
    return require('../dist/index.js');
  } catch (error) {
    throw new Error(
      `Built artifacts not found in dist/. Run "npm run build" first. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}

function formatIssues(issues) {
  return issues.map(({ path, message }) => {
    const field = path.join('.') || 'proof';
    return message.startsWith(`${field} `) ? message : `${field}: ${message}`;
  }).join(', ');
}

function parseEpoch(value, field) {
  if (typeof value !== 'string' || !POSITIVE_DECIMAL.test(value)) {
    throw new Error(`${field} must be a canonical positive decimal string`);
  }
  const epoch = BigInt(value);
  if (epoch > MAX_UINT256) {
    throw new Error(`${field} must fit in uint256`);
  }
  return epoch;
}

function normalizeProof(raw, index, schema) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`proof[${index}] must be an object`);
  }
  const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof, timestamp } = raw;
  const candidate = {
    agentId,
    stateHash,
    computationEpoch: parseEpoch(computationEpoch, `proof[${index}].computationEpoch`),
    x402ReceiptHash,
    zkProof,
  };
  if (timestamp !== undefined) candidate.timestamp = timestamp;

  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    throw new Error(`proof[${index}] is invalid: ${formatIssues(parsed.error.issues)}`);
  }
  return parsed.data;
}

function splitProofBatch(rawProofs) {
  if (!Array.isArray(rawProofs)) {
    throw new Error('proof batch must be a JSON array of execution proofs');
  }

  const { AgentExecutionProofSchema, SnarkRecursionOptimizer } = loadSdk();
  const optimizer = new SnarkRecursionOptimizer();
  const groups = new Map();

  rawProofs.forEach((raw, index) => {
    const proof = normalizeProof(raw, index, AgentExecutionProofSchema);
    const key = proof.agentId.toLowerCase();
    let group = groups.get(key);
    if (!group) {
      group = { agentId: key, proofs: [] };
      groups.set(key, group);
    }
    group.proofs.push(proof);
  });

  const orderedGroups = [...groups.values()].sort((a, b) =>
    a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0,
  );

  return {
    totalProofs: rawProofs.length,
    groups: orderedGroups.map((group) => {
      const { commitment, proofDigests } = optimizer.commitProofs(group.proofs);
      return {
        agentId: group.agentId,
        proofCount: group.proofs.length,
        epochs: group.proofs.map((proof) => proof.computationEpoch.toString(10)),
        commitment,
        proofDigests,
      };
    }),
  };
}

function main(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || (argv.length === 1 && argv[0].startsWith('-'))) {
    console.error(usage);
    return 2;
  }

  const inputPath = argv[0];
  try {
    let rawProofs = SAMPLE_PROOFS;
    if (inputPath !== undefined) {
      let text;
      try {
        text = readFileSync(inputPath, 'utf8');
      } catch (error) {
        throw new Error(`Unable to read proof batch: ${error instanceof Error ? error.message : String(error)}`);
      }
      try {
        rawProofs = JSON.parse(text);
      } catch (error) {
        throw new Error(`Unable to parse proof batch JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    console.log(JSON.stringify(splitProofBatch(rawProofs), null, 2));
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { splitProofBatch };
