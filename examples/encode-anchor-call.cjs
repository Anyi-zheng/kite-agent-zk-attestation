#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { encodeFunctionData } = require('viem');

const usage = [
  'Usage: node examples/encode-anchor-call.cjs [proof.json | -h | --help]',
  '',
  'Reads a serialized execution proof and prints the attestation digest, verifier public inputs',
  'and ABI calldata for KiteAgentZKAttestation.anchorAttestation.',
].join('\n');

const ANCHOR_ABI = [{
  type: 'function',
  name: 'anchorAttestation',
  stateMutability: 'nonpayable',
  inputs: [
    { name: 'agentId', type: 'bytes32' },
    { name: 'stateHash', type: 'bytes32' },
    { name: 'computationEpoch', type: 'uint256' },
    { name: 'x402ReceiptHash', type: 'bytes32' },
    { name: 'zkProof', type: 'bytes' },
  ],
  outputs: [{ name: 'attestationHash', type: 'bytes32' }],
}];

function buildReport(proof) {
  const {
    KiteZKAttestationRelay,
    deserializeAgentExecutionProof,
  } = require('../dist/index.js');
  const parsed = deserializeAgentExecutionProof(proof);
  const relay = new KiteZKAttestationRelay();
  const attestationDigest = relay.computeAttestationDigest(parsed);
  const publicInputs = relay.generateVerifierPublicInputs(parsed);
  const calldata = encodeFunctionData({
    abi: ANCHOR_ABI,
    functionName: 'anchorAttestation',
    args: [
      parsed.agentId,
      parsed.stateHash,
      parsed.computationEpoch,
      parsed.x402ReceiptHash,
      parsed.zkProof,
    ],
  });
  return {
    agentId: parsed.agentId,
    attestationDigest,
    publicInputs,
    calldata,
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let proofInput;
  if (args.length === 0) {
    proofInput = {
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch: '9007199254740993',
      x402ReceiptHash: '0x' + '33'.repeat(32),
      zkProof: '0x' + '44'.repeat(32),
    };
  } else {
    try {
      proofInput = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proof: ${error.message}`);
      process.exitCode = 2;
      proofInput = undefined;
    }
  }

  if (proofInput !== undefined) {
    try {
      console.log(JSON.stringify(buildReport(proofInput), null, 2));
    } catch (error) {
      console.error(`Invalid execution proof: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 2;
    }
  }
}
