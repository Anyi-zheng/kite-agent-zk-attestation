import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFunctionData, parseAbi, zeroAddress } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-ownership-call.cjs', import.meta.url));
const abi = parseAbi([
  'function transferOwnership(address newOwner)',
  'function acceptOwnership()',
]);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function decodeCalldata(calldata: string) {
  return decodeFunctionData({ abi, data: calldata as `0x${string}` });
}

describe('encode-ownership-call example CLI', () => {
  it('prints usage for help and rejects malformed arguments without stdout', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-ownership-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['transfer'], ['transfer', 'a', 'b'], ['accept', 'extra'], ['transfer', '0x1234']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/Usage: node examples\/encode-ownership-call\.cjs|Invalid arguments:/);
    }
  });

  it('encodes the sample ownership transfer', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const decoded = decodeCalldata(report.calldata);
    expect(decoded.functionName).toBe('transferOwnership');
    expect(decoded.args[0]?.toLowerCase()).toBe('0x' + '11'.repeat(20));
    expect(report.action).toBe('transfer');
    expect(report.newOwner.toLowerCase()).toBe('0x' + '11'.repeat(20));
  });

  it('accepts any address casing and permits the zero address to cancel a pending transfer', () => {
    const mixed = '0x' + 'AB'.repeat(20);
    const transfer = run(['transfer', mixed]);
    expect(transfer.status).toBe(0);
    expect(transfer.stderr).toBe('');
    const report = JSON.parse(transfer.stdout);
    const decoded = decodeCalldata(report.calldata);
    expect(decoded.functionName).toBe('transferOwnership');
    expect(decoded.args[0]?.toLowerCase()).toBe(mixed.toLowerCase());
    expect(report.newOwner).toBe(decoded.args[0]);

    const cancel = run(['transfer', zeroAddress]);
    expect(cancel.status).toBe(0);
    const cancelDecoded = decodeCalldata(JSON.parse(cancel.stdout).calldata);
    expect(cancelDecoded.functionName).toBe('transferOwnership');
    expect(cancelDecoded.args[0]?.toLowerCase()).toBe(zeroAddress);
  });

  it('encodes acceptOwnership with no arguments', () => {
    const result = run(['accept']);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const decoded = decodeCalldata(report.calldata);
    expect(decoded.functionName).toBe('acceptOwnership');
    expect(decoded.args).toBeUndefined();
    expect(report.action).toBe('accept');
  });
});
