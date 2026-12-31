import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keccak256, toHex } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-should-pass-updated.cjs', import.meta.url));
const topic = keccak256(toHex('ShouldPassUpdated(bool)'));
const encodeBool = (value: boolean) => `0x${value ? `${'0'.repeat(63)}1` : '0'.repeat(64)}`;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode ShouldPassUpdated example CLI', () => {
  it('prints usage for help and rejects unknown options', () => {
    for (const flag of ['-h', '--help']) {
      const result = run([flag]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toMatch(/^Usage: node examples\/decode-should-pass-updated\.cjs/);
    }
    for (const args of [['--bogus'], ['one.json', 'two.json'], ['-']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/decode-should-pass-updated\.cjs/);
    }
  });

  it('decodes the built-in sample and log files for both boolean values', () => {
    const sample = run([]);
    expect(sample.status).toBe(0);
    expect(sample.stderr).toBe('');
    expect(JSON.parse(sample.stdout)).toEqual({ shouldPass: true });

    const dir = mkdtempSync(join(tmpdir(), 'kite-should-pass-'));
    try {
      for (const shouldPass of [true, false]) {
        const file = join(dir, `${shouldPass}.json`);
        writeFileSync(file, JSON.stringify({ topics: [topic], data: encodeBool(shouldPass) }));
        const result = run([file]);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(JSON.parse(result.stdout)).toEqual({ shouldPass });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects unreadable files and logs from other events', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-should-pass-bad-'));
    try {
      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      const readFailure = run([malformed]);
      expect(readFailure.status).toBe(2);
      expect(readFailure.stderr).toContain('Unable to read log');

      const wrongTopic = join(dir, 'wrong-topic.json');
      writeFileSync(wrongTopic, JSON.stringify({ topics: [`0x${'11'.repeat(32)}`], data: encodeBool(true) }));
      const wrong = run([wrongTopic]);
      expect(wrong.status).toBe(1);
      expect(wrong.stderr).toContain('Unable to decode ShouldPassUpdated log');
      expect(wrong.stderr).toContain('not a ShouldPassUpdated event');

      const badPayload = join(dir, 'bad-payload.json');
      writeFileSync(badPayload, JSON.stringify({ topics: [topic], data: '0x' }));
      const payload = run([badPayload]);
      expect(payload.status).toBe(1);
      expect(payload.stderr).toContain('Unable to decode ShouldPassUpdated log');

      const badShape = join(dir, 'bad-shape.json');
      writeFileSync(badShape, JSON.stringify({ topics: topic, data: encodeBool(true) }));
      const shape = run([badShape]);
      expect(shape.status).toBe(1);
      expect(shape.stderr).toContain('log is not a ShouldPassUpdated event');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
