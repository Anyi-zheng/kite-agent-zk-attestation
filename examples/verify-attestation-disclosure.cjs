#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/verify-attestation-disclosure.cjs [disclosure.json | -h | --help]',
  '',
  'Verifies that an action is committed by the stateHash carried in an attestation',
  'proof, then reports the proof digest and verifier public inputs.',
  'With a JSON file, expects:',
  '{"proof":{"agentId":"0x...","stateHash":"0x...","computationEpoch":"1",',
  '"x402ReceiptHash":"0x...","zkProof":"0x..."},"action":"0x...",',
  '"path":[{"hash":"0x...","position":"left"|"right"}]}',
  'Without arguments, verifies a built-in sample tree and proof.',
].join('\n');

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatSchemaIssues(issues) {
  return issues
    .map(({ path, message }) => `${path.join('.') || 'proof'}: ${message}`)
    .join(', ');
}

function parseProof(raw) {
  if (!isPlainObject(raw)) {
    throw new Error('proof must be a JSON object');
  }
  if (typeof raw.computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(raw.computationEpoch)) {
    throw new Error('proof.computationEpoch must be a canonical positive decimal string');
  }
  const candidate = { ...raw, computationEpoch: BigInt(raw.computationEpoch) };
  const parsed = AgentExecutionProofSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new Error(`Invalid attestation proof: ${formatSchemaIssues(parsed.error.issues)}`);
  }
  return parsed.data;
}

function validateDisclosurePath(raw) {
  if (!Array.isArray(raw)) {
    throw new Error('path must be an array of Merkle steps');
  }
  const steps = [];
  for (const step of raw) {
    if (!isPlainObject(step)) {
      throw new Error('path steps must be objects with hash and position');
    }
    if (typeof step.hash !== 'string' || !BYTES32.test(step.hash)) {
      throw new Error('path step hash must be a 32-byte hex string');
    }
    if (step.position !== 'left' && step.position !== 'right') {
      throw new Error('path step position must be "left" or "right"');
    }
    steps.push({ hash: step.hash, position: step.position });
  }
  return steps;
}

function report(proof, action, path) {
  if (typeof action !== 'string' || !BYTES32.test(action)) {
    throw new Error('action must be a 32-byte hex string');
  }
  const steps = validateDisclosurePath(path);
  if (!verifyInclusionPath(action, steps, proof.stateHash)) {
    const error = new Error('Disclosure does not match proof stateHash');
    error.exitCode = 1;
    throw error;
  }
  const relay = new KiteZKAttestationRelay();
  return {
    verified: true,
    agentId: proof.agentId,
    computationEpoch: proof.computationEpoch.toString(),
    stateHash: proof.stateHash,
    action,
    attestationDigest: relay.computeAttestationDigest(proof),
    publicInputs: relay.generateVerifierPublicInputs(proof),
  };
}

let AgentExecutionProofSchema;
let KiteZKAttestationRelay;
let AgentStateTree;
let verifyInclusionPath;

try {
  const sdk = require('../dist/index.js');
  AgentExecutionProofSchema = sdk.AgentExecutionProofSchema;
  KiteZKAttestationRelay = sdk.KiteZKAttestationRelay;
  AgentStateTree = sdk.AgentStateTree;
  verifyInclusionPath = sdk.verifyInclusionPath;
} catch (error) {
  console.error(`Unable to load built SDK from dist/index.js: ${error.message}`);
  console.error('Run "npm run build" first.');
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    let proof;
    let action;
    let path;
    if (args.length === 0) {
      const actions = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}`);
      const tree = new AgentStateTree(actions);
      proof = {
        agentId: `0x${'aa'.repeat(32)}`,
        stateHash: tree.getRoot(),
        computationEpoch: 3n,
        x402ReceiptHash: `0x${'bb'.repeat(32)}`,
        zkProof: '0x1234',
      };
      action = actions[1];
      path = tree.getInclusionPath(1);
    } else {
      let input;
      try {
        input = JSON.parse(readFileSync(args[0], 'utf8'));
      } catch (error) {
        throw new Error(`Unable to read disclosure: ${error.message}`);
      }
      if (!isPlainObject(input)) {
        throw new Error('Disclosure JSON must be an object');
      }
      proof = parseProof(input.proof);
      action = input.action;
      path = input.path;
    }
    console.log(JSON.stringify(report(proof, action, path), null, 2));
  } catch (error) {
    console.error(error.message || String(error));
    process.exitCode = error.exitCode || 2;
  }
}
