import { createRequire } from 'node:module';
import { createPublicClient, custom, numberToHex } from 'viem';
import { expect, it } from 'vitest';
import { KITE_TESTNET_CONFIG } from '../src/types.js';

const { inspectAttestationContract } = createRequire(import.meta.url)('../examples/inspect-testnet.cjs');

it.each([0n, 9007199254740993n])('keeps inspector reads at height %s as the head advances', async height => {
  const tag = numberToHex(height);
  const reads: string[] = [];
  const client = createPublicClient({
    transport: custom({
      async request({ method, params }: { method: string; params: unknown[] }) {
        // A new block lands immediately after the inspector samples the head.
        if (method === 'eth_blockNumber') return tag;
        if (method === 'eth_getCode' || method === 'eth_call') {
          reads.push(String(params[1]));
          if (method === 'eth_getCode') return '0x60';
          // A padded word decodes as either an address or a uint256.
          return numberToHex(params[1] === tag ? 7 : 8, { size: 32 });
        }
        if (method === 'eth_getLogs') {
          expect(params[0]).toMatchObject({ fromBlock: tag, toBlock: tag });
          return [];
        }
        throw new Error('Unexpected RPC method: ' + method);
      },
    }, { retryCount: 0 }),
  });

  const report = await inspectAttestationContract(client, {
    config: KITE_TESTNET_CONFIG,
    agentId: '0x' + '11'.repeat(32),
    fromBlock: height,
  });
  expect(report.latestBlock).toBe(height.toString());
  expect(report.agent.latestEpoch).toBe('7');
  expect(reads.length).toBeGreaterThanOrEqual(6);
  expect(new Set(reads)).toEqual(new Set([tag]));
});

it('does not report a deployment that first appears in the next block', async () => {
  const client = createPublicClient({
    transport: custom({
      async request({ method, params }: { method: string; params: unknown[] }) {
        if (method === 'eth_blockNumber') return '0x2a';
        if (method === 'eth_getCode') return params[1] === '0x2a' ? '0x' : '0x60';
        throw new Error('No state reads expected before deployment');
      },
    }, { retryCount: 0 }),
  });
  const report = await inspectAttestationContract(client, { config: KITE_TESTNET_CONFIG });
  expect(report).toMatchObject({ latestBlock: '42', deployed: false });
});
