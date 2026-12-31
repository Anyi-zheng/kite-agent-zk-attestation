import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } from '../src/types.js';

const require = createRequire(import.meta.url);
const {
  inspectAttestationRecord,
  parseRecordArgs,
} = require('../examples/inspect-attestation-record.cjs');

const SAMPLE_DIGEST = `0x${'44'.repeat(32)}`;
const SAMPLE_AGENT = `0x${'11'.repeat(32)}`;
const SAMPLE_STATE = `0x${'22'.repeat(32)}`;
const SAMPLE_RECEIPT = `0x${'33'.repeat(32)}`;
const SAMPLE_ATTESTOR = '0x1111111111111111111111111111111111111111';
const NETWORKS = { testnet: KITE_TESTNET_CONFIG, mainnet: KITE_MAINNET_CONFIG };

describe('examples/inspect-attestation-record', () => {
  it('parses the digest and defaults to Kite Testnet', () => {
    const defaults = parseRecordArgs(['--digest', SAMPLE_DIGEST], NETWORKS);
    expect(defaults.network).toBe('testnet');
    expect(defaults.config).toEqual(KITE_TESTNET_CONFIG);
    expect(defaults.digest).toBe(SAMPLE_DIGEST);
    expect(defaults.rpcUrl).toBe(KITE_TESTNET_CONFIG.rpcUrl);

    const custom = parseRecordArgs([
      '--network', 'mainnet',
      '--digest', SAMPLE_DIGEST,
      '--rpc-url', 'https://rpc.example.invalid',
    ], NETWORKS);
    expect(custom.config).toEqual(KITE_MAINNET_CONFIG);
    expect(custom.rpcUrl).toBe('https://rpc.example.invalid');
  });

  it('rejects missing or malformed digests and invalid networks', () => {
    expect(() => parseRecordArgs([], NETWORKS)).toThrow(/--digest is required/);
    expect(() => parseRecordArgs(['--digest', '0x1234'], NETWORKS)).toThrow(/32-byte hex/);
    expect(() => parseRecordArgs(['--digest', `0x${'zz'.repeat(32)}`], NETWORKS)).toThrow(/32-byte hex/);
    expect(() => parseRecordArgs(['--digest', SAMPLE_DIGEST, '--network', 'sepolia'], NETWORKS))
      .toThrow(/Unsupported --network/);
  });

  it('rejects unknown flags, duplicate options, missing values, and unsafe RPC URLs', () => {
    expect(() => parseRecordArgs(['--digset', SAMPLE_DIGEST], NETWORKS)).toThrow(/Unknown argument/);
    expect(() => parseRecordArgs(['--digest', SAMPLE_DIGEST, '--digest', SAMPLE_DIGEST], NETWORKS))
      .toThrow(/Duplicate option/);
    expect(() => parseRecordArgs(['--digest'], NETWORKS)).toThrow(/Missing value for --digest/);
    expect(() => parseRecordArgs(['--digest', SAMPLE_DIGEST, '--rpc-url', 'https://rpc.example/a b'], NETWORKS))
      .toThrow(/whitespace or control characters/);
    expect(() => parseRecordArgs(['--digest', SAMPLE_DIGEST, '--rpc-url', 'https://user:pass@rpc.example'], NETWORKS))
      .toThrow(/credentials/);
    expect(() => parseRecordArgs(['--digest', SAMPLE_DIGEST, '--rpc-url', 'ftp://rpc.example'], NETWORKS))
      .toThrow(/HTTP\(S\) URL/);
    expect(parseRecordArgs(['--help'], NETWORKS)).toEqual({ help: true });
  });

  it('reports an undeployed contract without reading storage', async () => {
    let readCalls = 0;
    const client = {
      getBytecode: async () => undefined,
      readContract: async () => {
        readCalls++;
        return [];
      },
    };
    const report = await inspectAttestationRecord(client, {
      config: KITE_TESTNET_CONFIG,
      digest: SAMPLE_DIGEST,
    });
    expect(report).toEqual({
      network: KITE_TESTNET_CONFIG.name,
      chainId: KITE_TESTNET_CONFIG.chainId,
      contractAddress: KITE_TESTNET_CONFIG.contractAddress,
      digest: SAMPLE_DIGEST,
      deployed: false,
      found: false,
      record: null,
    });
    expect(readCalls).toBe(0);
  });

  it('formats a stored attestation record and big-integer fields as decimal strings', async () => {
    const reads: unknown[] = [];
    const client = {
      getBytecode: async () => '0x60806040',
      readContract: async (request: unknown) => {
        reads.push(request);
        return [SAMPLE_AGENT, SAMPLE_STATE, 9007199254740993n, 1767096000n, SAMPLE_ATTESTOR, SAMPLE_RECEIPT];
      },
    };
    const report = await inspectAttestationRecord(client, {
      config: KITE_TESTNET_CONFIG,
      digest: SAMPLE_DIGEST,
    });
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({
      address: KITE_TESTNET_CONFIG.contractAddress,
      functionName: 'attestations',
      args: [SAMPLE_DIGEST],
    });
    expect(report).toEqual({
      network: KITE_TESTNET_CONFIG.name,
      chainId: KITE_TESTNET_CONFIG.chainId,
      contractAddress: KITE_TESTNET_CONFIG.contractAddress,
      digest: SAMPLE_DIGEST,
      deployed: true,
      found: true,
      record: {
        agentId: SAMPLE_AGENT,
        stateHash: SAMPLE_STATE,
        computationEpoch: '9007199254740993',
        timestamp: '1767096000',
        attestor: SAMPLE_ATTESTOR,
        x402ReceiptHash: SAMPLE_RECEIPT,
      },
    });
  });

  it('treats an all-zero record as not found', async () => {
    const client = {
      getBytecode: async () => '0x60806040',
      readContract: async () => [
        `0x${'00'.repeat(32)}`,
        `0x${'00'.repeat(32)}`,
        0n,
        0n,
        '0x0000000000000000000000000000000000000000',
        `0x${'00'.repeat(32)}`,
      ],
    };
    const report = await inspectAttestationRecord(client, {
      config: KITE_MAINNET_CONFIG,
      digest: SAMPLE_DIGEST,
    });
    expect(report.deployed).toBe(true);
    expect(report.found).toBe(false);
    expect(report.record).toBeNull();
  });
});
