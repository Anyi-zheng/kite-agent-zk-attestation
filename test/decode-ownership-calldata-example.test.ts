import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, parseAbi } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-ownership-calldata.cjs', import.meta.url));
const abi = parseAbi([
  'function transferOwnership(address newOwner)',
  'function acceptOwnership()',
]);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('ownership calldata decoder CLI', () => {
  it.each(['-h', '--help'])('prints usage for %s', (flag) => {
    const result = run([flag]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Usage: node examples\/decode-ownership-calldata\.cjs/);
    expect(result.stderr).toBe('');
  });

  it.each([['a', 'b'], [''], ['--unknown'], ['-x']])('rejects invalid arguments %j', (...args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Usage: node examples\/decode-ownership-calldata\.cjs/);
  });

  it('decodes the built-in transferOwnership sample', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0xf2fde38b',
      functionName: 'transferOwnership',
      args: ['0x1111111111111111111111111111111111111111'],
      cancelsPendingTransfer: false,
    });
  });

  it('normalizes mixed-case newOwner addresses and accepts uppercase calldata', () => {
    const calldata = encodeFunctionData({
      abi,
      functionName: 'transferOwnership',
      args: ['0x2a1553fbe98a008fe3960098f9e7c057289c5753'],
    });
    const result = run([calldata.toUpperCase().replace('0X', '0x')]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0xf2fde38b',
      functionName: 'transferOwnership',
      args: ['0x2A1553fbe98a008fe3960098f9e7c057289C5753'],
      cancelsPendingTransfer: false,
    });
  });

  it('flags a zero-address transferOwnership as cancelling the pending transfer', () => {
    const calldata = encodeFunctionData({
      abi,
      functionName: 'transferOwnership',
      args: ['0x0000000000000000000000000000000000000000'],
    });
    const result = run([calldata]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0xf2fde38b',
      functionName: 'transferOwnership',
      args: ['0x0000000000000000000000000000000000000000'],
      cancelsPendingTransfer: true,
    });
  });

  it('decodes acceptOwnership calldata', () => {
    const calldata = encodeFunctionData({ abi, functionName: 'acceptOwnership' });
    const result = run([calldata]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      selector: '0x79ba5097',
      functionName: 'acceptOwnership',
      args: [],
      cancelsPendingTransfer: false,
    });
  });

  it.each([
    '0x',
    '1234',
    '0xzzzzzzzz',
    '0x12345',
    '0xdeadbeef',
    '0xf2fde38b' + '00'.repeat(31),
    '0x79ba5097' + '00'.repeat(32),
  ])('rejects invalid or unknown calldata %s', (calldata) => {
    const result = run([calldata]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).not.toBe('');
  });
});
