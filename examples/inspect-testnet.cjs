#!/usr/bin/env node
/**
 * Read-only inspector for the KiteAgentZKAttestation contract on Kite Testnet/Mainnet.
 * A custom --rpc-url must serve the selected network, checked with eth_chainId.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/inspect-testnet.cjs [--network testnet|mainnet] [--agent-id 0x...] [--from-block N] [--rpc-url URL]
 */
const { BaseError, HttpRequestError, createPublicClient, defineChain, http, parseAbi } = require('viem');

const MAX_LOG_BLOCK_RANGE = 10_000n;

const ATTESTATION_READ_ABI = parseAbi([
  'function chainId() view returns (uint256)',
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function verifier() view returns (address)',
  'function agentLatestEpoch(bytes32 agentId) view returns (uint256)',
  'event AttestationAnchored(bytes32 indexed attestationHash, bytes32 indexed agentId, bytes32 stateHash, uint256 computationEpoch, address indexed attestor, bytes32 x402ReceiptHash)',
]);

const ATTESTATION_ANCHORED_EVENT = ATTESTATION_READ_ABI.find(
  (item) => item.type === 'event' && item.name === 'AttestationAnchored',
);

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

const ALLOWED_VALUE_FLAGS = new Set(['--network', '--agent-id', '--from-block', '--rpc-url']);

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

function parseInspectArgs(argv, networks) {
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

  const agentId = values.get('--agent-id');
  if (agentId !== undefined && !/^0x[0-9a-fA-F]{64}$/.test(agentId)) {
    throw new Error('--agent-id must be a 32-byte hex string (0x + 64 hex chars)');
  }

  const fromBlockRaw = values.get('--from-block');
  let fromBlock;
  if (fromBlockRaw !== undefined) {
    if (!/^\d+$/.test(fromBlockRaw)) {
      throw new Error('--from-block must be a non-negative integer');
    }
    fromBlock = BigInt(fromBlockRaw);
  }

  const rpcUrl = values.get('--rpc-url') ?? config.rpcUrl;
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
    agentId,
    fromBlock,
  };
}

async function inspectAttestationContract(client, options) {
  const { config, agentId, fromBlock } = options;
  if (options.rpcUrl !== undefined && options.rpcUrl !== config.rpcUrl) {
    const chainId = await client.getChainId();
    if (chainId !== config.chainId) {
      throw new Error(`RPC chain mismatch for ${config.name}: expected ${config.chainId}, received ${chainId}`);
    }
  }
  const latestBlock = await client.getBlockNumber();
  const bytecode = await client.getBytecode({ address: config.contractAddress });

  if (!bytecode || bytecode === '0x') {
    return {
      network: config.name,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
      latestBlock: latestBlock.toString(),
      deployed: false,
    };
  }

  const [contractChainId, owner, pendingOwner, verifier] = await Promise.all([
    client.readContract({
      address: config.contractAddress,
      abi: ATTESTATION_READ_ABI,
      functionName: 'chainId',
    }),
    client.readContract({
      address: config.contractAddress,
      abi: ATTESTATION_READ_ABI,
      functionName: 'owner',
    }),
    client.readContract({
      address: config.contractAddress,
      abi: ATTESTATION_READ_ABI,
      functionName: 'pendingOwner',
    }),
    client.readContract({
      address: config.contractAddress,
      abi: ATTESTATION_READ_ABI,
      functionName: 'verifier',
    }),
  ]);

  const result = {
    network: config.name,
    chainId: contractChainId.toString(),
    contractAddress: config.contractAddress,
    latestBlock: latestBlock.toString(),
    deployed: true,
    owner,
    pendingOwner,
    verifier,
  };

  if (agentId !== undefined) {
    const latestEpoch = await client.readContract({
      address: config.contractAddress,
      abi: ATTESTATION_READ_ABI,
      functionName: 'agentLatestEpoch',
      args: [agentId],
    });
    result.agent = {
      agentId,
      latestEpoch: latestEpoch.toString(),
    };
  }

  if (fromBlock !== undefined) {
    if (fromBlock > latestBlock) {
      throw new RangeError(`--from-block (${fromBlock}) cannot exceed latest block (${latestBlock})`);
    }
    if (latestBlock - fromBlock > MAX_LOG_BLOCK_RANGE) {
      throw new RangeError(`Block range exceeds max limit of ${MAX_LOG_BLOCK_RANGE} blocks`);
    }
    const logs = await client.getLogs({
      address: config.contractAddress,
      event: ATTESTATION_ANCHORED_EVENT,
      args: agentId ? { agentId } : undefined,
      fromBlock,
      toBlock: latestBlock,
    });
    result.events = logs.map((log) => ({
      blockNumber: log.blockNumber?.toString() ?? null,
      transactionHash: log.transactionHash ?? null,
      attestationHash: log.args.attestationHash,
      agentId: log.args.agentId,
      stateHash: log.args.stateHash,
      computationEpoch: log.args.computationEpoch?.toString() ?? null,
      attestor: log.args.attestor,
      x402ReceiptHash: log.args.x402ReceiptHash,
    }));
  }

  return result;
}

async function main() {
  const parsed = parseInspectArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(
      'Usage: node examples/inspect-testnet.cjs [--network testnet|mainnet] [--agent-id 0x<64 hex>] [--from-block N] [--rpc-url URL]',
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
  const report = await inspectAttestationContract(client, parsed);
  console.log(JSON.stringify(report, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    // viem errors may include the full RPC URL, request body and provider response.
    if (err instanceof BaseError) {
      const status = err instanceof HttpRequestError && Number.isInteger(err.status) ? ` (HTTP ${err.status})` : '';
      console.error(`Error: RPC request failed${status}. Check the endpoint and network configuration.`);
    } else {
      console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exitCode = 1;
  });
}

module.exports = {
  ATTESTATION_READ_ABI,
  MAX_LOG_BLOCK_RANGE,
  inspectAttestationContract,
  parseInspectArgs,
};
