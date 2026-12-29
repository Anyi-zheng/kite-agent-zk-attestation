import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { keccak256, stringToHex } from 'viem';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/encode-set-should-pass-call.cjs', import.meta.url));
const require = createRequire(import.meta.url);
const { encodeSetShouldPassCall, parsePassFlag } = require(script);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const selector = keccak256(stringToHex('setShouldPass(bool)')).slice(0, 10);
const word = (value: boolean) => value ? '1'.padStart(64, '0') : '0'.padStart(64, '0');

describe('setShouldPass calldata encoder example', () => {
  it('encodes true and false as the expected selector plus ABI bool word', () => {
    expect(encodeSetShouldPassCall(true)).toBe(selector + word(true));
    expect(encodeSetShouldPassCall(false)).toBe(selector + word(false));
    expect(selector).toHaveLength(10);
    expect(word(true)).toBe('0'.repeat(63) + '1');
  });

  it('parses CLI booleans strictly', () => {
    expect(parsePassFlag('true')).toBe(true);
    expect(parsePassFlag('false')).toBe(false);
    for (const value of ['True', '1', 'yes', '', ' false']) {
      expect(() => parsePassFlag(value)).toThrow('expected true or false');
    }
  });

  it('prints only the encoded calldata for valid flags', () => {
    const enabled = run(['true']);
    expect(enabled.status).toBe(0);
    expect(enabled.stdout).toBe(encodeSetShouldPassCall(true) + '\n');
    expect(enabled.stderr).toBe('');

    const disabled = run(['false']);
    expect(disabled.status).toBe(0);
    expect(disabled.stdout).toBe(encodeSetShouldPassCall(false) + '\n');
  });

  it('prints usage for help and exits 2 for invalid arguments', () => {
    for (const flag of ['-h', '--help']) {
      const result = run([flag]);
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toMatch(/^Usage: node examples\/encode-set-should-pass-call\.cjs/);
      expect(result.stderr).toBe('');
    }
    for (const args of [[], ['yes'], ['true', 'false'], ['--unknown']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('Usage: node examples/encode-set-should-pass-call.cjs');
      expect(result.stdout).toBe('');
    }
  });
});
