import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAddress, keccak256, stringToHex } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-verifier-updated-event.cjs', import.meta.url));
const eventTopic = keccak256(stringToHex('VerifierUpdated(address,address)'));
const oldVerifier = getAddress('0x1111111111111111111111111111111111111111');
const newVerifier = getAddress('0x2222222222222222222222222222222222222222');

function addressTopic(address: string): string {
  return `0x${address.slice(2).padStart(64, '0')}`;
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-verifier-updated-event example CLI', () => {
  it('prints usage for help and rejects unknown options', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-verifier-updated-event\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/decode-verifier-updated-event\.cjs/);
  });

  it('decodes the built-in sample VerifierUpdated log', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Event: VerifierUpdated(address,address)');
    expect(result.stdout).toContain(`oldVerifier: ${oldVerifier}`);
    expect(result.stdout).toContain(`newVerifier: ${newVerifier}`);
  });

  it('decodes a JSON log file regardless of topic hex case', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-verifier-event-'));
    try {
      const file = join(dir, 'log.json');
      writeFileSync(
        file,
        JSON.stringify({
          topics: [
            eventTopic,
            addressTopic(oldVerifier).toUpperCase().replace('0X', '0x'),
            addressTopic(newVerifier),
          ],
          data: '0x',
          blockNumber: '0x10',
        }),
      );
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain(`oldVerifier: ${oldVerifier}`);
      expect(result.stdout).toContain(`newVerifier: ${newVerifier}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects wrong signature topics, missing topics, padded garbage and non-empty data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-verifier-event-bad-'));
    try {
      const cases: Array<[string, unknown, RegExp]> = [
        ['wrong-topic', { topics: [keccak256(stringToHex('Other()')), addressTopic(oldVerifier), addressTopic(newVerifier)], data: '0x' }, /does not match/],
        ['missing-topic', { topics: [eventTopic, addressTopic(oldVerifier)], data: '0x' }, /Expected 3 topics/],
        ['bad-padding', { topics: [eventTopic, `0x01${'0'.repeat(22)}${oldVerifier.slice(2)}`, addressTopic(newVerifier)], data: '0x' }, /non-zero padding/],
        ['zero-address', { topics: [eventTopic, `0x${'0'.repeat(64)}`, addressTopic(newVerifier)], data: '0x' }, /zero address/],
        ['non-empty-data', { topics: [eventTopic, addressTopic(oldVerifier), addressTopic(newVerifier)], data: '0x01' }, /data must be 0x/],
        ['not-object', [], /must be a JSON object/],
      ];
      for (const [name, log, message] of cases) {
        const file = join(dir, `${name}.json`);
        writeFileSync(file, JSON.stringify(log));
        const result = run([file]);
        expect(result.status, name).toBe(1);
        expect(result.stderr, name).toMatch(message);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports unreadable or malformed JSON files with exit code 2', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-verifier-event-io-'));
    try {
      const missing = run([join(dir, 'missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/Unable to read event log/);

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{');
      const result = run([malformed]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/Unable to read event log/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
