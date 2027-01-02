import { describe, it, expect } from 'vitest';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { type Hex } from 'viem';

const agent = ('0x' + '11'.repeat(32)) as Hex;
const otherAgent = ('0x' + '22'.repeat(32)) as Hex;
const digest = ('0x' + 'aa'.repeat(32)) as Hex;

describe('AttestationPrunerDaemon.getRecordsByAgent validation', () => {
  const makeDaemon = () => {
    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation({
      agentId: agent,
      epoch: 1n,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    });
    return daemon;
  };

  it.each(['not-hex', '', 123, null, undefined, {}])(
    'rejects invalid agent ID %s instead of reporting an empty result',
    (badAgentId) => {
      const daemon = makeDaemon();
      expect(() => daemon.getRecordsByAgent(badAgentId as never))
        .toThrow('agentId must be a hex string (0x...)');
      expect(daemon.getRecordCount()).toBe(1);
    }
  );

  it('still returns empty results for a valid but untracked agent', () => {
    const daemon = makeDaemon();
    expect(daemon.getRecordsByAgent(otherAgent)).toEqual([]);
    expect(daemon.getRecordsByAgent(agent)).toHaveLength(1);
  });

  it('rejects non-string agent IDs even when they resemble hex values', () => {
    const daemon = makeDaemon();
    expect(() => daemon.getRecordsByAgent(0x11 as never))
      .toThrow('agentId must be a hex string (0x...)');
    expect(() => daemon.getRecordsByAgent([agent] as never))
      .toThrow('agentId must be a hex string (0x...)');
    expect(daemon.getRecordCount()).toBe(1);
  });
});
