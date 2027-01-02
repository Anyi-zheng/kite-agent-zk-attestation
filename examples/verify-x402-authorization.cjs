#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { getAddress, isAddress, recoverTypedDataAddress } = require('viem');

const UINT256_MAX = 2n ** 256n - 1n;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const UNSIGNED_DECIMAL = /^(0|[1-9][0-9]{0,77})$/;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const SIGNATURE_65_BYTES = /^0x[0-9a-fA-F]{130}$/;

const TOP_LEVEL_FIELDS = new Set(['domain', 'authorization', 'signature', 'now']);
const DOMAIN_FIELDS = new Set(['name', 'version', 'chainId', 'verifyingContract']);
const AUTHORIZATION_FIELDS = new Set([
  'from',
  'to',
  'value',
  'validAfter',
  'validBefore',
  'nonce',
]);

const TRANSFER_AUTHORIZATION_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' },
  ],
};

const SAMPLE_AUTHORIZATION = {
  domain: {
    name: 'Kite USD',
    version: '1',
    chainId: 2368,
    verifyingContract: '0x2222222222222222222222222222222222222222',
  },
  authorization: {
    from: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
    to: '0x3333333333333333333333333333333333333333',
    value: '1000000',
    validAfter: '0',
    validBefore: '4102444800',
    nonce: `0x${'ab'.repeat(32)}`,
  },
  signature:
    '0x70bf232a074d56e40b8d3619cb810104a11233c054fcfe5c078b823f440bb45939fb11f385b142a1c7a6ac2d771fc19c25f41119c54e19918f34c56a94c44f171c',
  now: 1767225600,
};

const USAGE = [
  'Usage: node examples/verify-x402-authorization.cjs [authorization.json | -h | --help]',
  '',
  'Verifies an EIP-3009 TransferWithAuthorization signature and validity window',
  'for an x402 payment receipt. Without arguments, verifies a built-in sample.',
  '',
  'Input JSON:',
  '  domain:        { name, version, chainId, verifyingContract }',
  '  authorization: { from, to, value, validAfter, validBefore, nonce }',
  '  signature:     0x-prefixed 65-byte ECDSA signature',
  '  now:           optional Unix timestamp in seconds (defaults to current time)',
  '',
  'Exit codes: 0 valid, 1 verification failed, 2 input error.',
].join('\n');

function assertPlainObject(value, field) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
}

function assertKnownFields(object, allowed, field) {
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) {
      throw new Error(`${field} has unexpected field: ${key}`);
    }
  }
}

function parseUint256(value, field) {
  let parsed;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${field} must be a non-negative safe integer or canonical decimal string`);
    }
    parsed = BigInt(value);
  } else if (typeof value === 'string') {
    if (!UNSIGNED_DECIMAL.test(value)) {
      throw new Error(`${field} must be a canonical unsigned decimal string`);
    }
    parsed = BigInt(value);
  } else {
    throw new Error(`${field} must be a non-negative safe integer or canonical decimal string`);
  }
  if (parsed > UINT256_MAX) {
    throw new Error(`${field} exceeds uint256`);
  }
  return parsed;
}

function parseSafeTimestamp(value, field) {
  const parsed = parseUint256(value, field);
  if (parsed > MAX_SAFE_BIGINT) {
    throw new Error(`${field} must not exceed the maximum safe integer`);
  }
  return Number(parsed);
}

function parseAddress(value, field) {
  if (typeof value !== 'string' || !isAddress(value, { strict: true })) {
    throw new Error(`${field} must be a valid EIP-55 address`);
  }
  return getAddress(value);
}

function normalizeAuthorization(raw, nowOverride) {
  assertPlainObject(raw, 'input');
  assertKnownFields(raw, TOP_LEVEL_FIELDS, 'input');

  assertPlainObject(raw.domain, 'domain');
  assertKnownFields(raw.domain, DOMAIN_FIELDS, 'domain');
  if (typeof raw.domain.name !== 'string' || !raw.domain.name.trim()) {
    throw new Error('domain.name must be a non-empty string');
  }
  if (typeof raw.domain.version !== 'string' || !raw.domain.version.trim()) {
    throw new Error('domain.version must be a non-empty string');
  }
  const chainId = parseSafeTimestamp(raw.domain.chainId, 'domain.chainId');
  if (chainId === 0) {
    throw new Error('domain.chainId must be positive');
  }
  const verifyingContract = parseAddress(raw.domain.verifyingContract, 'domain.verifyingContract');

  assertPlainObject(raw.authorization, 'authorization');
  assertKnownFields(raw.authorization, AUTHORIZATION_FIELDS, 'authorization');
  const from = parseAddress(raw.authorization.from, 'authorization.from');
  const to = parseAddress(raw.authorization.to, 'authorization.to');
  const value = parseUint256(raw.authorization.value, 'authorization.value');
  const validAfter = parseUint256(raw.authorization.validAfter, 'authorization.validAfter');
  const validBefore = parseUint256(raw.authorization.validBefore, 'authorization.validBefore');
  if (typeof raw.authorization.nonce !== 'string' || !BYTES32.test(raw.authorization.nonce)) {
    throw new Error('authorization.nonce must be a 32-byte hex string');
  }

  if (typeof raw.signature !== 'string' || !SIGNATURE_65_BYTES.test(raw.signature)) {
    throw new Error('signature must be a 65-byte hex string');
  }

  let now;
  if (nowOverride !== undefined) {
    now = parseSafeTimestamp(nowOverride, 'now');
  } else if (raw.now !== undefined) {
    now = parseSafeTimestamp(raw.now, 'now');
  } else {
    now = Math.floor(Date.now() / 1000);
  }

  return {
    domain: {
      name: raw.domain.name,
      version: raw.domain.version,
      chainId,
      verifyingContract,
    },
    authorization: {
      from,
      to,
      value: value.toString(),
      validAfter: validAfter.toString(),
      validBefore: validBefore.toString(),
      nonce: raw.authorization.nonce.toLowerCase(),
    },
    signature: raw.signature.toLowerCase(),
    now,
  };
}

async function verifyAuthorization(raw, nowOverride) {
  const normalized = normalizeAuthorization(raw, nowOverride);
  const domain = normalized.domain;
  const authorization = normalized.authorization;
  const message = {
    from: authorization.from,
    to: authorization.to,
    value: BigInt(authorization.value),
    validAfter: BigInt(authorization.validAfter),
    validBefore: BigInt(authorization.validBefore),
    nonce: authorization.nonce,
  };

  let signer = null;
  let signatureValid = false;
  try {
    signer = await recoverTypedDataAddress({
      domain,
      types: TRANSFER_AUTHORIZATION_TYPES,
      primaryType: 'TransferWithAuthorization',
      message,
      signature: normalized.signature,
    });
    signatureValid = signer.toLowerCase() === authorization.from.toLowerCase();
  } catch {
    signer = null;
    signatureValid = false;
  }

  const now = BigInt(normalized.now);
  const withinValidityWindow = now >= message.validAfter && now < message.validBefore;

  return {
    valid: signatureValid && withinValidityWindow,
    signatureValid,
    signer,
    expectedSigner: authorization.from,
    withinValidityWindow,
    now: normalized.now,
    validAfter: authorization.validAfter,
    validBefore: authorization.validBefore,
    nonce: authorization.nonce,
    domain,
    authorization: {
      from: authorization.from,
      to: authorization.to,
      value: authorization.value,
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(USAGE);
    return 0;
  }
  if (args.length > 1 || (args.length === 1 && args[0].startsWith('-'))) {
    console.error(USAGE);
    return 2;
  }

  let candidate = SAMPLE_AUTHORIZATION;
  if (args.length === 1) {
    try {
      candidate = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read authorization: ${error.message}`);
      return 2;
    }
  }

  try {
    const result = await verifyAuthorization(candidate);
    console.log(JSON.stringify(result, null, 2));
    return result.valid ? 0 : 1;
  } catch (error) {
    console.error(`Invalid authorization: ${error.message}`);
    return 2;
  }
}

module.exports = {
  SAMPLE_AUTHORIZATION,
  normalizeAuthorization,
  verifyAuthorization,
};

if (require.main === module) {
  main().then((code) => {
    if (code !== 0) process.exitCode = code;
  });
}
