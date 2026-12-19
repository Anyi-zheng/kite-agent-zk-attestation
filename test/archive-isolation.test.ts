import { expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AttestationPrunerDaemon, type EpochArchiveEntry } from '../src/pruner.js';
const entry = (): EpochArchiveEntry => ({ agentId: '0x01', epoch: 5n, anchoredTimestamp: Date.now(), attestationDigest: '0x02' });
it('copies records at ingestion so later caller edits cannot change pruning', () => {
  const archive = new AttestationPrunerDaemon();
  const written = entry(); archive.recordAttestation(written);
  written.anchoredTimestamp = 0; written.epoch = 1n;
  expect(archive.prune({retentionEpochThreshold: 5n}).prunedCount).toBe(0);
  expect(archive.getRecords()[0]!.epoch).toBe(5n);
});
it('copies queried records and arrays so edits cannot remove retained data', () => {
  const archive = new AttestationPrunerDaemon(); archive.recordAttestation(entry());
  const read = archive.getRecords(); read[0]!.anchoredTimestamp = 0; read[0]!.epoch = 0n;
  expect(archive.prune({retentionEpochThreshold: 5n})).toMatchObject({prunedCount: 0, retainedCount: 1});
  expect(archive.getRecords()[0]!.epoch).toBe(5n);
});
it('returns isolated copies from agent queries', () => {
  const archive = new AttestationPrunerDaemon(); archive.recordAttestation(entry());
  const read = archive.getRecordsByAgent('0x01') as EpochArchiveEntry[];
  read[0]!.epoch = 0n; read[0]!.anchoredTimestamp = 0;
  read.push({ ...entry(), epoch: 6n });
  expect(archive.getRecordsByAgent('0x01')[0]!.epoch).toBe(5n);
  expect(archive.getRecordCount()).toBe(1);
});
it('matches agent queries case-insensitively', () => {
  const archive = new AttestationPrunerDaemon();
  const agentId = ('0x' + 'AB'.repeat(32)) as Hex;
  archive.recordAttestation({ ...entry(), agentId });
  expect(archive.getRecordsByAgent(agentId)).toHaveLength(1);
  expect(archive.getRecordsByAgent(agentId.toLowerCase() as Hex)).toHaveLength(1);
});
