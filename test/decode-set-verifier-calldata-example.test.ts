import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, parseAbi, zeroAddress } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-set-verifier-calldata.cjs', import.meta.url));
const abi = parseAbi(['function setVerifier(address _newVerifier)']);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('setVerifier calldata decoder CLI', () => {
  it.each(['-h', '--help'])('prints usage for %s', (flag) => {
    const result = run([flag]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Usage: node examples\/decode-set-verifier-calldata\.cjs/);
    expect(result.stderr).toBe('');
  });

  it.each([['a', 'b'], [''], ['--unknown'], ['-x']])('rejects invalid arguments %j', (...args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Usage: node examples\/decode-set-verifier-calldata\.cjs/);
  });

  it('decodes the built-in setVerifier sample', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0x5437988d',
      functionName: 'setVerifier',
      args: ['0x1111111111111111111111111111111111111111'],
      isZeroAddress: false,
    });
  });

  it('checksums mixed-case addresses and accepts uppercase calldata', () => {
    const calldata = encodeFunctionData({
      abi,
      functionName: 'setVerifier',
      args: ['0x89c57532a1553fbe98a008fe3960098f9e7c0572'],
    });
    const result = run([calldata.toUpperCase().replace('0X', '0x')]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0x5437988d',
      functionName: 'setVerifier',
      args: ['0x89c57532A1553FBe98a008fe3960098f9E7C0572'],
      isZeroAddress: false,
    });
  });

  it('flags a zero-address setVerifier call', () => {
    const calldata = encodeFunctionData({ abi, functionName: 'setVerifier', args: [zeroAddress] });
    const result = run([calldata]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0x5437988d',
      functionName: 'setVerifier',
      args: [zeroAddress],
      isZeroAddress: true,
    });
  });

  it.each([
    '0x',
    '1234',
    '0xzzzzzzzz',
    '0x12345',
    '0xdeadbeef',
    '0x5437988d' + '00'.repeat(31),
    '0x5437988d' + '00'.repeat(33),
    '0xa9059cbb' + '00'.repeat(32),
  ])('rejects invalid or unknown calldata %s', (calldata) => {
    const result = run([calldata]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).not.toBe('');
  });
});
