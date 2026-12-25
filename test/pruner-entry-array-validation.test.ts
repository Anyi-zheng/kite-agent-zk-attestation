import { describe, expect, it } from 'vitest';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';

const agent = ('0x' + '11'.repeat(32)) as EpochArchiveEntry['agentId'];
const digest = ('0x' + 'aa'.repeat(32)) as EpochArchiveEntry['attestationDigest'];

describe('AttestationPrunerDaemon.recordAttestation entry type validation', () => {
  it('rejects an array carrying valid record fields without storing it', () => {
    const daemon = new AttestationPrunerDaemon();
    const existing: EpochArchiveEntry = {
      agentId: agent,
      epoch: 1n,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    };
    daemon.recordAttestation(existing);

    const arrayEntry: unknown[] = [];
    Object.assign(arrayEntry, {
      agentId: ('0x' + '22'.repeat(32)) as EpochArchiveEntry['agentId'],
      epoch: 2n,
      anchoredTimestamp: Date.now(),
      attestationDigest: ('0x' + 'bb'.repeat(32)) as EpochArchiveEntry['attestationDigest'],
    });

    expect(() => daemon.recordAttestation(arrayEntry as unknown as EpochArchiveEntry))
      .toThrow('entry must be an object');
    expect(daemon.getRecordCount()).toBe(1);
    expect(daemon.getRecords()).toEqual([existing]);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['number', 42],
    ['string', 'entry'],
    ['function', () => ({})],
  ])('rejects %s entries with a TypeError', (_label, entry) => {
    const daemon = new AttestationPrunerDaemon();
    expect(() => daemon.recordAttestation(entry as never)).toThrow(TypeError);
    expect(daemon.getRecordCount()).toBe(0);
  });

  it('still accepts a class instance whose fields are prototype getters', () => {
    class Entry implements EpochArchiveEntry {
      get agentId() { return agent; }
      get epoch() { return 3n; }
      get anchoredTimestamp() { return 1_000; }
      get attestationDigest() { return digest; }
    }

    const daemon = new AttestationPrunerDaemon();
    daemon.recordAttestation(new Entry());
    expect(daemon.getRecords()).toEqual([{
      agentId: agent,
      epoch: 3n,
      anchoredTimestamp: 1_000,
      attestationDigest: digest,
    }]);
  });
});
