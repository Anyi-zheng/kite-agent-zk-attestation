import { createRequire } from 'node:module';
import { createPublicClient, custom, numberToHex } from 'viem';
import { expect, it } from 'vitest';
import { KITE_TESTNET_CONFIG } from '../src/types.js';

const { inspectAttestationContract } = createRequire(import.meta.url)('../examples/inspect-testnet.cjs');
const word = (n: bigint) => numberToHex(n, { size: 32 });
const epoch = 9007199254740993n;
const data = word(4n) + word(epoch).slice(2) + word(5n).slice(2);

function inspect(fault?: 'data' | 'topic') {
  const client = createPublicClient({
    transport: custom({
      async request({ method, params }: { method: string; params: unknown[] }) {
        if (method === 'eth_blockNumber') return '0x2a';
        if (method === 'eth_getCode') return '0x60';
        if (method === 'eth_call') return word(1n);
        if (method === 'eth_getLogs') {
          const filter = params[0] as { topics: string[] };
          const topics = [filter.topics[0], word(1n), word(2n), word(3n)];
          const log = { address: KITE_TESTNET_CONFIG.contractAddress, blockNumber: '0x2a', topics, data };
          if (fault === 'data') return [log, { ...log, data: word(4n) }];
          if (fault === 'topic') return [log, { ...log, topics: topics.slice(0, 3) }];
          return [log];
        }
        throw new Error('Unexpected RPC method: ' + method);
      },
    }, { retryCount: 0 }),
  });
  return inspectAttestationContract(client, { config: KITE_TESTNET_CONFIG, fromBlock: 42n });
}

it('preserves complete anchored events including large epochs', async () => {
  const report = await inspect();
  expect(report.events).toMatchObject([{ computationEpoch: epoch.toString(), x402ReceiptHash: word(5n) }]);
});

it.each(['data', 'topic'] as const)('rejects a partial event with missing %s after a valid event', async fault => {
  await expect(inspect(fault)).rejects.toThrow('Incomplete AttestationAnchored event at index 1');
});
