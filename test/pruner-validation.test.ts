import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { type Hex } from 'viem';

const agent: Hex = '0x1111111111111111111111111111111111111111111111111111111111111111';
const digest: Hex = '0xaaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111';

describe('AttestationPrunerDaemon constructor validation', () => {
  it.each([-1, 0, 1.5, Number.NaN])('rejects invalid maxRetainedCapacity %s', (capacity) => {
    expect(() => new AttestationPrunerDaemon(3600_000, capacity)).toThrow(RangeError);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid defaultMaxAgeMs %s', (maxAge) => {
    expect(() => new AttestationPrunerDaemon(maxAge)).toThrow(RangeError);
  });

  it('accepts a capacity of 1 and keeps only the newest epoch', () => {
    const daemon = new AttestationPrunerDaemon(3600_000, 1);
    for (const epoch of [1n, 2n, 3n]) {
      daemon.recordAttestation({ agentId: agent, epoch, anchoredTimestamp: Date.now(), attestationDigest: digest });
    }
    expect(daemon.getRecordCount()).toBe(1);
    expect(daemon.getRecords()[0].epoch).toBe(3n);
  });

  it('keeps unbounded behaviour when capacity is omitted', () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation({ agentId: agent, epoch: 1n, anchoredTimestamp: Date.now(), attestationDigest: digest });
    expect(daemon.getRecordCount()).toBe(1);
  });
});

describe('AttestationPrunerDaemon.recordAttestation validation', () => {
  const valid = { agentId: agent, epoch: 1n, anchoredTimestamp: Date.now(), attestationDigest: digest };

  it.each([
    ['agentId', { agentId: undefined }],
    ['agentId', { agentId: 'not-hex' }],
    ['attestationDigest', { attestationDigest: 12 }],
    ['epoch', { epoch: 'abc' }],
    ['epoch', { epoch: 0n }],
    ['epoch', { epoch: 2n ** 256n }],
  ])('rejects a malformed %s without storing the entry', (_field, override) => {
    const daemon = new AttestationPrunerDaemon();
    expect(() => daemon.recordAttestation({ ...valid, ...override } as never)).toThrow();
    expect(daemon.getRecordCount()).toBe(0);
    expect(() => daemon.getRecordsByAgent(agent)).not.toThrow();
    expect(() => daemon.prune({ targetAgentIds: [agent] })).not.toThrow();
  });

  it('rejects a non-object entry', () => {
    expect(() => new AttestationPrunerDaemon().recordAttestation(null as never)).toThrow(TypeError);
  });

  it('snapshots entry fields once so accessors cannot pass validation and then store different values', () => {
    const daemon = new AttestationPrunerDaemon();
    const timestamp = Date.now();
    let agentReads = 0;
    let epochReads = 0;
    let timestampReads = 0;
    const entry = {
      get agentId(): Hex {
        agentReads++;
        return agentReads === 1 ? agent : ('not-hex' as Hex);
      },
      get epoch(): bigint {
        epochReads++;
        return epochReads <= 2 ? 1n : 0n;
      },
      get anchoredTimestamp(): number {
        timestampReads++;
        return timestampReads === 1 ? timestamp : 0;
      },
      get attestationDigest(): Hex {
        return digest;
      },
    };

    daemon.recordAttestation(entry as never);

    expect(agentReads).toBe(1);
    expect(epochReads).toBe(1);
    expect(timestampReads).toBe(1);
    expect(daemon.getRecords()).toEqual([
      { agentId: agent, epoch: 1n, anchoredTimestamp: timestamp, attestationDigest: digest },
    ]);
  });
});

describe('AttestationPrunerDaemon targetAgentIds validation', () => {
  it.each([
    ['an empty string', ''],
    ['a single agent ID string', agent],
    ['null', null],
    ['a Set', new Set([agent])],
  ])('rejects %s without pruning or previewing', (_label, targetAgentIds) => {
    const daemon = new AttestationPrunerDaemon(1000);
    daemon.recordAttestation({ agentId: agent, epoch: 1n, anchoredTimestamp: 1, attestationDigest: digest });
    const filter = { targetAgentIds } as never;

    for (const run of [() => daemon.prune(filter), () => daemon.previewPrune(filter)]) {
      expect(run).toThrow(TypeError);
      expect(run).toThrow('targetAgentIds must be an array of hex strings');
    }
    expect(daemon.getRecordCount()).toBe(1);
  });
});
