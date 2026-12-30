import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeEventTopics, getAddress, keccak256, toHex } from 'viem';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { OWNERSHIP_EVENT_ABI, decodeOwnershipEvents } = require('../examples/decode-ownership-events.cjs');

const script = fileURLToPath(new URL('../examples/decode-ownership-events.cjs', import.meta.url));
const ZERO = '0x0000000000000000000000000000000000000000';
const OWNER = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
const NEXT = '0x1234567890abcdef1234567890abcdef12345678';
const THIRD = '0xfedcba0987654321fedcba0987654321fedcba09';

function ownershipLog(eventName: string, previousOwner: string, newOwner: string) {
  return {
    topics: encodeEventTopics({ abi: OWNERSHIP_EVENT_ABI, eventName, args: { previousOwner, newOwner } }),
    data: '0x',
  };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-ownership-events example CLI', () => {
  it('decodes the ownership handover timeline in order and skips unrelated logs', () => {
    const events = decodeOwnershipEvents([
      ownershipLog('OwnershipTransferred', ZERO, OWNER),
      { topics: [keccak256(toHex('VerifierUpdated(address,address)'))], data: '0x' },
      ownershipLog('OwnershipTransferStarted', OWNER, NEXT),
      ownershipLog('OwnershipTransferred', OWNER, NEXT),
    ]);
    expect(events).toEqual([
      { eventName: 'OwnershipTransferred', previousOwner: getAddress(ZERO), newOwner: getAddress(OWNER) },
      { eventName: 'OwnershipTransferStarted', previousOwner: getAddress(OWNER), newOwner: getAddress(NEXT) },
      { eventName: 'OwnershipTransferred', previousOwner: getAddress(OWNER), newOwner: getAddress(NEXT) },
    ]);
  });

  it('matches the event topic case-insensitively and checksums decoded addresses', () => {
    const log = ownershipLog('OwnershipTransferStarted', OWNER, THIRD);
    const events = decodeOwnershipEvents([
      { topics: [log.topics[0].toUpperCase().replace('0X', '0x'), log.topics[1], log.topics[2]], data: '0x' },
    ]);
    expect(events).toEqual([
      { eventName: 'OwnershipTransferStarted', previousOwner: getAddress(OWNER), newOwner: getAddress(THIRD) },
    ]);
  });

  it('rejects malformed logs instead of silently skipping them', () => {
    const valid = ownershipLog('OwnershipTransferred', OWNER, NEXT);
    expect(() => decodeOwnershipEvents('not-an-array')).toThrow(/logs must be an array/);
    expect(() => decodeOwnershipEvents([null])).toThrow(/log 0 must be an object/);
    expect(() => decodeOwnershipEvents([[]])).toThrow(/log 0 must be an object/);
    expect(() => decodeOwnershipEvents([{}])).toThrow(/log 0 must have a 32-byte hex topic0/);
    expect(() => decodeOwnershipEvents([{ topics: ['0x1234'], data: '0x' }])).toThrow(/32-byte hex topic0/);
    expect(() => decodeOwnershipEvents([{ ...valid, topics: valid.topics.slice(0, 2) }]))
      .toThrow(/must carry previousOwner and newOwner address topics/);
    expect(() => decodeOwnershipEvents([{ ...valid, topics: [valid.topics[0], valid.topics[1], `0x${'11'.repeat(32)}`] }]))
      .toThrow(/must carry previousOwner and newOwner address topics/);
    expect(() => decodeOwnershipEvents([{ ...valid, data: '0x1234' }]))
      .toThrow(/must not contain extra data/);
  });

  it('prints the built-in ownership sample as JSON', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const events = JSON.parse(result.stdout);
    expect(events).toHaveLength(3);
    expect(events[0]).toEqual({
      eventName: 'OwnershipTransferred',
      previousOwner: getAddress(ZERO),
      newOwner: getAddress(OWNER),
    });
    expect(events[1].eventName).toBe('OwnershipTransferStarted');
    expect(events[2]).toEqual({
      eventName: 'OwnershipTransferred',
      previousOwner: getAddress(OWNER),
      newOwner: getAddress(NEXT),
    });
  });

  it('prints usage for help and rejects invalid argument shapes', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-ownership-events\.cjs/);

    const unknown = run(['--bogus']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/^Usage: node examples\/decode-ownership-events\.cjs/);

    const extra = run(['a.json', 'b.json']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/decode-ownership-events\.cjs/);
  });

  it('decodes logs from a JSON file and reports input failures with exit code 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-ownership-'));
    try {
      const logsFile = join(dir, 'logs.json');
      writeFileSync(logsFile, JSON.stringify([
        ownershipLog('OwnershipTransferred', ZERO, OWNER),
        ownershipLog('OwnershipTransferStarted', OWNER, NEXT),
      ]));
      const valid = run([logsFile]);
      expect(valid.status).toBe(0);
      expect(valid.stderr).toBe('');
      expect(JSON.parse(valid.stdout)).toHaveLength(2);

      const malformedJson = join(dir, 'malformed.json');
      writeFileSync(malformedJson, '{not json');
      const badJson = run([malformedJson]);
      expect(badJson.status).toBe(2);
      expect(badJson.stderr).toMatch(/Unable to read logs:/);

      const badShape = join(dir, 'shape.json');
      writeFileSync(badShape, JSON.stringify({ topics: [] }));
      const badShapeResult = run([badShape]);
      expect(badShapeResult.status).toBe(2);
      expect(badShapeResult.stderr).toMatch(/Unable to decode ownership events: logs must be an array/);

      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/Unable to read logs:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
