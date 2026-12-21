import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const require = createRequire(import.meta.url);
const {
  inspectAttestationContract,
  parseInspectArgs,
} = require('../examples/inspect-testnet.cjs');

const SAMPLE_AGENT = `0x${'11'.repeat(32)}`;
const SAMPLE_OWNER = '0x1111111111111111111111111111111111111111';
const SAMPLE_VERIFIER = '0x2222222222222222222222222222222222222222';
const ZERO_ADDR = '0x0000000000000000000000000000000000000000';

const NETWORKS = { testnet: KITE_TESTNET_CONFIG, mainnet: KITE_MAINNET_CONFIG };

describe('examples/inspect-testnet', () => {
  it('parses CLI flags and defaults to Kite Testnet', () => {
    const defaults = parseInspectArgs([], NETWORKS);
    expect(defaults.network).toBe('testnet');
    expect(defaults.config).toEqual(KITE_TESTNET_CONFIG);
    expect(defaults.rpcUrl).toBe(KITE_TESTNET_CONFIG.rpcUrl);

    const custom = parseInspectArgs([
      '--network', 'mainnet',
      '--agent-id', SAMPLE_AGENT,
      '--from-block', '100',
      '--rpc-url', 'https://rpc.example.invalid',
    ], NETWORKS);
    expect(custom.config).toEqual(KITE_MAINNET_CONFIG);
    expect(custom.agentId).toBe(SAMPLE_AGENT);
    expect(custom.fromBlock).toBe(100n);
    expect(custom.rpcUrl).toBe('https://rpc.example.invalid');
  });

  it('rejects invalid network, agentId, fromBlock, and credentialed rpcUrl', () => {
    expect(() => parseInspectArgs(['--network', 'sepolia'], NETWORKS)).toThrow(/Unsupported --network/);
    expect(() => parseInspectArgs(['--agent-id', '0x1234'], NETWORKS)).toThrow(/32-byte hex/);
    expect(() => parseInspectArgs(['--from-block', '-5'], NETWORKS)).toThrow(/non-negative integer/);
    expect(() => parseInspectArgs(['--rpc-url', 'https://user:pass@rpc.example'], NETWORKS)).toThrow(/credentials/);
  });

  it('rejects unknown flags, stray positional arguments, duplicate options, and missing values', () => {
    expect(() => parseInspectArgs(['--netwrok', 'mainnet'], NETWORKS)).toThrow(/Unknown argument "--netwrok"/);
    expect(() => parseInspectArgs(['mainnet'], NETWORKS)).toThrow(/Unknown argument "mainnet"/);
    expect(() => parseInspectArgs(['--help', '--bogus'], NETWORKS)).toThrow(/Unknown argument "--bogus"/);
    expect(() => parseInspectArgs(['--network', 'testnet', '--network', 'mainnet'], NETWORKS)).toThrow(/Duplicate option "--network"/);
    expect(() => parseInspectArgs(['--network'], NETWORKS)).toThrow(/Missing value for --network/);
    expect(() => parseInspectArgs(['--network', '--from-block', '10'], NETWORKS)).toThrow(/Missing value for --network/);
    expect(parseInspectArgs(['--help'], NETWORKS)).toEqual({ help: true });
  });

  it('reports deployed: false cleanly when no contract bytecode exists', async () => {
    const client = {
      getBlockNumber: async () => 500n,
      getBytecode: async () => undefined,
    };
    const report = await inspectAttestationContract(client, { config: KITE_TESTNET_CONFIG });
    expect(report).toEqual({
      network: KITE_TESTNET_CONFIG.name,
      chainId: KITE_TESTNET_CONFIG.chainId,
      contractAddress: KITE_TESTNET_CONFIG.contractAddress,
      latestBlock: '500',
      deployed: false,
    });
  });

  it('reads contract state, big-integer epochs, and AttestationAnchored events', async () => {
    const largeEpoch = 9007199254740993n;
    const stateHash = `0x${'22'.repeat(32)}`;
    const receiptHash = `0x${'33'.repeat(32)}`;
    const attestationHash = `0x${'44'.repeat(32)}`;
    const txHash = `0x${'55'.repeat(32)}`;

    const client = {
      getBlockNumber: async () => 250n,
      getBytecode: async () => '0x60806040',
      readContract: async ({ functionName }: { functionName: string }) => {
        switch (functionName) {
          case 'chainId': return 2368n;
          case 'owner': return SAMPLE_OWNER;
          case 'pendingOwner': return ZERO_ADDR;
          case 'verifier': return SAMPLE_VERIFIER;
          case 'agentLatestEpoch': return largeEpoch;
          default: throw new Error(`Unexpected call: ${functionName}`);
        }
      },
      getLogs: async () => [
        {
          blockNumber: 245n,
          transactionHash: txHash,
          args: {
            attestationHash,
            agentId: SAMPLE_AGENT,
            stateHash,
            computationEpoch: largeEpoch,
            attestor: SAMPLE_OWNER,
            x402ReceiptHash: receiptHash,
          },
        },
      ],
    };

    const report = await inspectAttestationContract(client, {
      config: KITE_TESTNET_CONFIG,
      agentId: SAMPLE_AGENT,
      fromBlock: 200n,
    });

    expect(report.deployed).toBe(true);
    expect(report.chainId).toBe('2368');
    expect(report.owner).toBe(SAMPLE_OWNER);
    expect(report.verifier).toBe(SAMPLE_VERIFIER);
    expect(report.agent).toEqual({ agentId: SAMPLE_AGENT, latestEpoch: '9007199254740993' });
    expect(report.events).toEqual([
      {
        blockNumber: '245',
        transactionHash: txHash,
        attestationHash,
        agentId: SAMPLE_AGENT,
        stateHash,
        computationEpoch: '9007199254740993',
        attestor: SAMPLE_OWNER,
        x402ReceiptHash: receiptHash,
      },
    ]);
  });

  it('requires a bytes32 receipt hash and an explicit log range', () => {
    expect(() => parseInspectArgs(['--receipt-hash', '0x1234', '--from-block', '0'], NETWORKS))
      .toThrow(/32-byte hex/);
    expect(() => parseInspectArgs(['--receipt-hash', SAMPLE_AGENT], NETWORKS))
      .toThrow(/requires --from-block/);
  });

  it('filters non-indexed x402 receipts locally and preserves matching log order', async () => {
    const hash = `0x${'ab'.repeat(32)}`;
    const options = parseInspectArgs([
      '--agent-id', SAMPLE_AGENT, '--from-block', '0', '--receipt-hash', hash,
    ], NETWORKS);
    const client = {
      getBlockNumber: async () => 5n,
      getBytecode: async () => '0x60',
      readContract: async () => 1n,
      getLogs: async ({ args }: { args: unknown }) => {
        expect(args).toEqual({ agentId: SAMPLE_AGENT });
        return [hash, SAMPLE_AGENT, undefined, hash.replaceAll('ab', 'AB')].map((x402ReceiptHash, i) => ({
          blockNumber: BigInt(i), args: { x402ReceiptHash },
        }));
      },
    };
    const report = await inspectAttestationContract(client, options);
    expect(report.events.map((event: { blockNumber: string }) => event.blockNumber)).toEqual(['0', '3']);
    const empty = await inspectAttestationContract(client, { ...options, receiptHash: `0x${'cc'.repeat(32)}` });
    expect(empty.events).toEqual([]);
  });

  it('rejects out-of-bounds or oversized log query block ranges', async () => {
    const client = {
      getBlockNumber: async () => 20_000n,
      getBytecode: async () => '0x60806040',
      readContract: async ({ functionName }: { functionName: string }) =>
        functionName === 'chainId' ? 2368n : SAMPLE_OWNER,
    };
    await expect(
      inspectAttestationContract(client, { config: KITE_TESTNET_CONFIG, fromBlock: 20_001n }),
    ).rejects.toThrow(RangeError);
    await expect(
      inspectAttestationContract(client, { config: KITE_TESTNET_CONFIG, fromBlock: 1n }),
    ).rejects.toThrow(RangeError);
  });
});
