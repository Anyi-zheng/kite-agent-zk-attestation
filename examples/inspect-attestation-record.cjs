#!/usr/bin/env node
/**
 * Read-only inspector for a single anchored attestation record on Kite Chain.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/inspect-attestation-record.cjs --digest 0x... [--network testnet|mainnet] [--rpc-url URL]
 */
const { createPublicClient, defineChain, http, parseAbi } = require('viem');

const ATTESTATION_RECORD_ABI = parseAbi([
  'function attestations(bytes32 attestationHash) view returns (bytes32 agentId, bytes32 stateHash, uint256 computationEpoch, uint256 timestamp, address attestor, bytes32 x402ReceiptHash)',
]);

const ALLOWED_VALUE_FLAGS = new Set(['--network', '--digest', '--rpc-url']);

function loadNetworkConfigs() {
  try {
    const { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } = require('../dist/index.js');
    return { testnet: KITE_TESTNET_CONFIG, mainnet: KITE_MAINNET_CONFIG };
  } catch (err) {
    throw new Error(
      `Built artifacts not found in dist/. Run "npm run build" first. (${err instanceof Error ? err.message : String(err)})`,
    );
  }
}

function parseFlags(argv) {
  if (!Array.isArray(argv)) {
    throw new TypeError('argv must be an array of strings');
  }
  const values = new Map();
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== 'string') {
      throw new TypeError('CLI arguments must be strings');
    }
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (!ALLOWED_VALUE_FLAGS.has(arg)) {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
    if (values.has(arg)) {
      throw new Error(`Duplicate option "${arg}"`);
    }
    const next = argv[i + 1];
    if (next === undefined || typeof next !== 'string' || next.startsWith('--')) {
      throw new Error(`Missing value for ${arg}`);
    }
    values.set(arg, next);
    i++;
  }

  return { help, values };
}

function parseRecordArgs(argv, networks) {
  const { help, values } = parseFlags(argv);
  if (help) {
    return { help: true };
  }

  const resolvedNetworks = networks ?? loadNetworkConfigs();
  const network = (values.get('--network') ?? 'testnet').trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(resolvedNetworks, network)) {
    throw new Error(`Unsupported --network "${network}" (expected testnet or mainnet)`);
  }
  const config = resolvedNetworks[network];

  const digest = values.get('--digest');
  if (digest === undefined) {
    throw new Error('--digest is required');
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(digest)) {
    throw new Error('--digest must be a 32-byte hex string (0x + 64 hex chars)');
  }

  const rpcUrl = values.get('--rpc-url') ?? config.rpcUrl;
  if (typeof rpcUrl !== 'string' || /[\u0000-\u001F\u007F\s]/.test(rpcUrl)) {
    throw new Error('--rpc-url must not contain whitespace or control characters');
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(rpcUrl);
  } catch {
    throw new Error('--rpc-url must be a valid HTTP(S) URL');
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
    throw new Error('--rpc-url must be an HTTP(S) URL without embedded credentials');
  }

  return {
    help: false,
    network,
    config,
    rpcUrl,
    digest,
  };
}

async function inspectAttestationRecord(client, options) {
  const { config, digest } = options;
  const report = {
    network: config.name,
    chainId: config.chainId,
    contractAddress: config.contractAddress,
    digest,
  };

  const bytecode = await client.getBytecode({ address: config.contractAddress });
  if (!bytecode || bytecode === '0x') {
    return { ...report, deployed: false, found: false, record: null };
  }

  const result = await client.readContract({
    address: config.contractAddress,
    abi: ATTESTATION_RECORD_ABI,
    functionName: 'attestations',
    args: [digest],
  });
  const [agentId, stateHash, computationEpoch, timestamp, attestor, x402ReceiptHash] = result;
  const found = timestamp !== 0n;

  return {
    ...report,
    deployed: true,
    found,
    record: found
      ? {
        agentId,
        stateHash,
        computationEpoch: computationEpoch.toString(),
        timestamp: timestamp.toString(),
        attestor,
        x402ReceiptHash,
      }
      : null,
  };
}

async function main() {
  const parsed = parseRecordArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(
      'Usage: node examples/inspect-attestation-record.cjs --digest 0x<64 hex> [--network testnet|mainnet] [--rpc-url URL]',
    );
    return;
  }

  const chain = defineChain({
    id: parsed.config.chainId,
    name: parsed.config.name,
    nativeCurrency: { name: 'KITE', symbol: 'KITE', decimals: 18 },
    rpcUrls: { default: { http: [parsed.rpcUrl] } },
  });
  const client = createPublicClient({
    chain,
    transport: http(parsed.rpcUrl, { timeout: 10_000 }),
  });
  const report = await inspectAttestationRecord(client, parsed);
  console.log(JSON.stringify(report, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}

module.exports = {
  ATTESTATION_RECORD_ABI,
  inspectAttestationRecord,
  parseRecordArgs,
};
