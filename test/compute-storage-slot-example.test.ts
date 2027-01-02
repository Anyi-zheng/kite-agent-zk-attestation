import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/compute-storage-slot.cjs', import.meta.url));
const SAMPLE_KEY = '0x' + '11'.repeat(32);

const EXPECTED_SLOTS: Record<string, string> = {
  attestations: '0x3b31255a9f930bb80359c3ba2fef22133cd773f2653bd87c6035861658aa0882',
  agentLatestEpoch: '0x3408821a6ee18ded1824589351edb99fa12abb821b004c34389e3ac2e3b22506',
  agentOperator: '0xac00b23a846b2a9258ef918be58333f931a077ed9d20285597a29c7a7d0357cc',
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('contract storage slot CLI', () => {
  it('prints deterministic sample mapping slots without arguments', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const rows = JSON.parse(result.stdout);
    expect(rows.map((row: { mapping: string; slot: number }) => [row.mapping, row.slot])).toEqual([
      ['attestations', 3],
      ['agentLatestEpoch', 4],
      ['agentOperator', 5],
    ]);
    expect(Object.fromEntries(rows.map((row: { mapping: string; storageSlot: string }) => [row.mapping, row.storageSlot])))
      .toEqual(EXPECTED_SLOTS);
  });

  it.each(Object.entries(EXPECTED_SLOTS))('computes the %s mapping slot for an explicit key', (mapping, storageSlot) => {
    const result = run([mapping, SAMPLE_KEY]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      mapping,
      slot: mapping === 'attestations' ? 3 : mapping === 'agentLatestEpoch' ? 4 : 5,
      key: SAMPLE_KEY,
      storageSlot,
    });
  });

  it('treats uppercase and lowercase hex keys as the same slot input', () => {
    const lower = run(['attestations', '0x' + 'ab'.repeat(32)]);
    const upper = run(['attestations', '0x' + 'AB'.repeat(32)]);
    expect(lower.status).toBe(0);
    expect(upper.status).toBe(0);
    expect(JSON.parse(upper.stdout).storageSlot).toBe(JSON.parse(lower.stdout).storageSlot);
    expect(JSON.parse(upper.stdout).key).toBe('0x' + 'AB'.repeat(32));
  });

  it.each(['-h', '--help'])('prints usage for %s', (flag) => {
    const result = run([flag]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('compute-storage-slot.cjs');
    expect(result.stdout).toContain('attestations');
  });

  it('rejects unknown mappings, malformed keys, and wrong argument counts with exit code 2', () => {
    for (const args of [
      ['unknown', SAMPLE_KEY],
      ['attestations', '0x1234'],
      ['attestations', 'not-hex'],
      ['attestations'],
      ['attestations', SAMPLE_KEY, 'extra'],
      ['--help', 'extra'],
    ]) {
      const result = run(args);
      expect(result.status, args.join(' ')).toBe(2);
      expect(result.stdout, args.join(' ')).toBe('');
    }
  });
});
