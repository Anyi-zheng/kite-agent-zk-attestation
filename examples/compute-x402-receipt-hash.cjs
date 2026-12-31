#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { hashTypedData, isAddress } = require('viem');

const usage = [
  'Usage: node examples/compute-x402-receipt-hash.cjs [authorization.json | -h | --help]',
  '',
  'Computes the EIP-712 digest of an x402 TransferWithAuthorization (EIP-3009)',
  'and uses it as x402ReceiptHash in an agent attestation proof.',
  'With a JSON file, expects {"domain":{...},"authorization":{...},"proof":{...}};',
  'proof is optional. Without arguments, runs a built-in sample authorization.',
].join('\n');

const MAX_UINT256 = 2n ** 256n - 1n;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const UINT_DECIMAL = /^(0|[1-9][0-9]*)$/;
const POSITIVE_DECIMAL = /^[1-9][0-9]*$/;
const WHOLE_BYTE_HEX = /^0x(?:[0-9a-fA-F]{2})+$/;

const TRANSFER_WITH_AUTHORIZATION_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' },
  ],
};

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseUint(value, field, allowZero) {
  let parsed;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    parsed = BigInt(value);
  } else if (typeof value === 'string' && (allowZero ? UINT_DECIMAL : POSITIVE_DECIMAL).test(value)) {
    parsed = BigInt(value);
  } else {
    throw new Error(`${field} must be ${allowZero ? 'a non-negative' : 'a positive'} decimal integer`);
  }
  if (!allowZero && parsed === 0n) {
    throw new Error(`${field} must be a positive decimal integer`);
  }
  if (parsed > MAX_UINT256) throw new Error(`${field} must fit in uint256`);
  return parsed;
}

function requireString(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function validateDomain(raw) {
  if (!isPlainObject(raw)) throw new Error('domain must be a JSON object');
  const name = requireString(raw.name, 'domain.name');
  const version = requireString(raw.version, 'domain.version');
  const chainId = parseUint(raw.chainId, 'domain.chainId', false);
  if (chainId > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('domain.chainId must be a safe positive integer');
  }
  if (typeof raw.verifyingContract !== 'string' || !isAddress(raw.verifyingContract)) {
    throw new Error('domain.verifyingContract must be a 20-byte hex address');
  }
  return { name, version, chainId, verifyingContract: raw.verifyingContract };
}

function validateAuthorization(raw) {
  if (!isPlainObject(raw)) throw new Error('authorization must be a JSON object');
  for (const field of ['from', 'to']) {
    if (typeof raw[field] !== 'string' || !isAddress(raw[field])) {
      throw new Error(`authorization.${field} must be a 20-byte hex address`);
    }
  }
  if (typeof raw.nonce !== 'string' || !BYTES32.test(raw.nonce)) {
    throw new Error('authorization.nonce must be a 32-byte hex string');
  }
  return {
    from: raw.from,
    to: raw.to,
    value: parseUint(raw.value, 'authorization.value', true),
    validAfter: parseUint(raw.validAfter, 'authorization.validAfter', true),
    validBefore: parseUint(raw.validBefore, 'authorization.validBefore', true),
    nonce: raw.nonce,
  };
}

function computeReceiptHash(domain, authorization) {
  return hashTypedData({
    domain,
    types: TRANSFER_WITH_AUTHORIZATION_TYPES,
    primaryType: 'TransferWithAuthorization',
    message: authorization,
  });
}

function validateProof(raw) {
  if (!isPlainObject(raw)) throw new Error('proof must be a JSON object');
  if (typeof raw.agentId !== 'string' || !BYTES32.test(raw.agentId)) {
    throw new Error('proof.agentId must be a 32-byte hex string');
  }
  if (typeof raw.stateHash !== 'string' || !BYTES32.test(raw.stateHash)) {
    throw new Error('proof.stateHash must be a 32-byte hex string');
  }
  if (typeof raw.zkProof !== 'string' || !WHOLE_BYTE_HEX.test(raw.zkProof)) {
    throw new Error('proof.zkProof must be a non-empty hex string of whole bytes');
  }
  return {
    agentId: raw.agentId,
    stateHash: raw.stateHash,
    computationEpoch: parseUint(raw.computationEpoch, 'proof.computationEpoch', false),
    zkProof: raw.zkProof,
  };
}

const sample = {
  domain: {
    name: 'USDC',
    version: '2',
    chainId: 84532,
    verifyingContract: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
  },
  authorization: {
    from: '0x1111111111111111111111111111111111111111',
    to: '0x2222222222222222222222222222222222222222',
    value: '250000',
    validAfter: '0',
    validBefore: '1767225600',
    nonce: '0x' + 'aa'.repeat(32),
  },
  proof: {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '7',
    zkProof: '0xabcd',
  },
};

function run(input) {
  if (!isPlainObject(input)) throw new Error('input must be a JSON object');
  const domain = validateDomain(input.domain);
  const authorization = validateAuthorization(input.authorization);
  const receiptHash = computeReceiptHash(domain, authorization);
  const lines = [`x402 receipt hash: ${receiptHash}`];
  if (input.proof !== undefined) {
    const proof = validateProof(input.proof);
    // The relay only needs the proof fields to derive the digest; no verifier is called here.
    const { KiteZKAttestationRelay } = require('../dist/index.js');
    const relay = new KiteZKAttestationRelay();
    const attestationProof = { ...proof, x402ReceiptHash: receiptHash };
    const digest = relay.computeAttestationDigest(attestationProof);
    const [agentId, stateHash, computationEpoch, boundReceiptHash] =
      relay.generateVerifierPublicInputs(attestationProof);
    lines.push(`attestation digest: ${digest}`);
    lines.push('verifier public inputs:');
    lines.push(`  agentId: ${agentId}`);
    lines.push(`  stateHash: ${stateHash}`);
    lines.push(`  computationEpoch: ${BigInt(computationEpoch).toString()}`);
    lines.push(`  x402ReceiptHash: ${boundReceiptHash}`);
  }
  return lines.join('\n');
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let input = sample;
  if (args.length === 1) {
    try {
      input = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read authorization JSON: ${error.message}`);
      process.exitCode = 2;
      input = undefined;
    }
  }
  if (input !== undefined) {
    try {
      console.log(run(input));
    } catch (error) {
      console.error(`Unable to compute x402 receipt hash: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
