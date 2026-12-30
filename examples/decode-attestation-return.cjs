#!/usr/bin/env node
const { decodeFunctionResult, encodeFunctionResult, parseAbi } = require('viem');

const ATTESTATION_READ_ABI = parseAbi([
  'function chainId() view returns (uint256)',
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function verifier() view returns (address)',
  'function agentLatestEpoch(bytes32 agentId) view returns (uint256)',
  'function agentOperator(bytes32 agentId) view returns (address)',
  'function attestations(bytes32 digest) view returns (bytes32 agentId, bytes32 stateHash, uint256 computationEpoch, uint256 timestamp, address attestor, bytes32 x402ReceiptHash)',
]);

const READ_GETTERS = new Set([
  'chainId',
  'owner',
  'pendingOwner',
  'verifier',
  'agentLatestEpoch',
  'agentOperator',
  'attestations',
]);

const usage = [
  'Usage: node examples/decode-attestation-return.cjs [getter 0x<return-data> | -h | --help]',
  '',
  'Getters: chainId, owner, pendingOwner, verifier, agentLatestEpoch, agentOperator, attestations.',
  'Without arguments, decodes a sample attestations(bytes32) eth_call return value.',
  'The input is the raw hex returned by eth_call, not ABI-encoded calldata.',
].join('\n');

function decodeAttestationReturn(functionName, rawData) {
  if (typeof functionName !== 'string' || !READ_GETTERS.has(functionName)) {
    throw new TypeError(`Unknown read getter: ${String(functionName)}`);
  }
  if (typeof rawData !== 'string') {
    throw new TypeError('return data must be a hex string');
  }
  const data = rawData.trim();
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(data)) {
    throw new Error('return data must be a non-empty even-length hex string');
  }

  let decoded;
  try {
    decoded = decodeFunctionResult({
      abi: ATTESTATION_READ_ABI,
      functionName,
      data,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new Error(`Unable to decode ${functionName} return data: ${detail}`);
  }

  if (functionName === 'attestations') {
    const [agentId, stateHash, computationEpoch, timestamp, attestor, x402ReceiptHash] = decoded;
    return {
      agentId,
      stateHash,
      computationEpoch: computationEpoch.toString(),
      timestamp: timestamp.toString(),
      attestor,
      x402ReceiptHash,
    };
  }
  return typeof decoded === 'bigint' ? decoded.toString() : decoded;
}

function createSampleReturnData() {
  return encodeFunctionResult({
    abi: ATTESTATION_READ_ABI,
    functionName: 'attestations',
    result: [
      `0x${'11'.repeat(32)}`,
      `0x${'22'.repeat(32)}`,
      9007199254740993n,
      1700000000n,
      `0x${'33'.repeat(20)}`,
      `0x${'44'.repeat(32)}`,
    ],
  });
}

function main(argv) {
  if (argv.length === 0) {
    const functionName = 'attestations';
    const result = decodeAttestationReturn(functionName, createSampleReturnData());
    console.log(JSON.stringify({ functionName, result }, null, 2));
    return;
  }
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (argv.length !== 2) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  const [functionName, data] = argv;
  try {
    const result = decodeAttestationReturn(functionName, data);
    console.log(JSON.stringify({ functionName, result }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = {
  ATTESTATION_READ_ABI,
  READ_GETTERS,
  createSampleReturnData,
  decodeAttestationReturn,
};
