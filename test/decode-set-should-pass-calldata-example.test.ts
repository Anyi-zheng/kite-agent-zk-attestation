import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, parseAbi, toFunctionSelector } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-set-should-pass-calldata.cjs', import.meta.url));
const abi = parseAbi(['function setShouldPass(bool shouldPass)']);
const SELECTOR = toFunctionSelector('function setShouldPass(bool)');

function encode(shouldPass: boolean) {
  return encodeFunctionData({ abi, functionName: 'setShouldPass', args: [shouldPass] });
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('setShouldPass calldata decoder CLI', () => {
  it.each(['-h', '--help'])('prints usage for %s', (flag) => {
    const help = run([flag]);
    expect(help.status).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-set-should-pass-calldata\.cjs/);
  });

  it.each([['--unknown'], [''], ['a', 'b']])('rejects invalid arguments %j', (...args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Usage: node examples\/decode-set-should-pass-calldata\.cjs/);
  });

  it('decodes the built-in sample calldata', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      functionName: 'setShouldPass',
      selector: SELECTOR,
      shouldPass: true,
    });
  });

  it('decodes true and false calldata, including uppercase hex input', () => {
    for (const shouldPass of [true, false]) {
      const calldata = encode(shouldPass);
      const result = run([calldata]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        functionName: 'setShouldPass',
        selector: SELECTOR,
        shouldPass,
      });
    }

    const uppercase = encode(false).toUpperCase().replace('0X', '0x');
    const upperResult = run([uppercase]);
    expect(upperResult.status).toBe(0);
    expect(JSON.parse(upperResult.stdout).shouldPass).toBe(false);
  });

  it.each([
    ['non-hex', '0xzz'],
    ['odd length', SELECTOR + '0'],
    ['wrong length', SELECTOR],
    ['wrong selector', '0x' + 'deadbeef' + '0'.repeat(64)],
    ['non-canonical bool', SELECTOR + '0'.repeat(63) + '2'],
  ])('exits 1 for %s calldata', (_label, calldata) => {
    const result = run([calldata]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^setShouldPass calldata decode failed:/);
  });
});
