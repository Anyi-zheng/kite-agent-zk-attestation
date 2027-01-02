#!/usr/bin/env node
const { encodeFunctionData, parseAbi } = require('viem');

const ABI = parseAbi([
  'function attestations(bytes32 digest) view returns (bytes32 agentId, bytes32 stateHash, uint256 computationEpoch, uint256 timestamp, address attestor, bytes32 x402ReceiptHash)',
  'function agentLatestEpoch(bytes32 agentId) view returns (uint256)',
  'function agentOperator(bytes32 agentId) view returns (address)',
]);

const GETTERS = new Set(['attestations', 'agentLatestEpoch', 'agentOperator']);
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;

const usage = [
  'Usage: node examples/encode-registry-getter-call.cjs [getter 0x<64 hex> | -h | --help]',
  '',
  'Getters: attestations <digest>, agentLatestEpoch <agentId>, agentOperator <agentId>',
  'Without arguments, prints encoded eth_call calldata for all three getters',
  'using a deterministic sample identifier.',
].join('\n');

const SAMPLE_IDENTIFIER = `0x${'11'.repeat(32)}`;

function encodeRegistryGetterCall(getter, identifier) {
  if (typeof getter !== 'string' || !GETTERS.has(getter)) {
    throw new TypeError(`Unknown registry getter: ${getter}`);
  }
  if (typeof identifier !== 'string' || !BYTES32.test(identifier)) {
    throw new TypeError('identifier must be a 32-byte hex string (0x...)');
  }
  // bytes32 values are case-insensitive; canonicalize so sample and decoded output match.
  const normalized = identifier.toLowerCase();
  const calldata = encodeFunctionData({ abi: ABI, functionName: getter, args: [normalized] });
  return {
    getter,
    args: [normalized],
    calldata,
  };
}

function main(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (args.length === 0) {
    const report = [...GETTERS].map((getter) => encodeRegistryGetterCall(getter, SAMPLE_IDENTIFIER));
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  if (args.length !== 2) {
    console.error(usage);
    return 2;
  }
  try {
    const report = encodeRegistryGetterCall(args[0], args[1]);
    console.log(JSON.stringify(report, null, 2));
    return 0;
  } catch (error) {
    if (error instanceof TypeError) {
      console.error(error.message);
      console.error(usage);
      return 2;
    }
    throw error;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { encodeRegistryGetterCall, GETTERS };
