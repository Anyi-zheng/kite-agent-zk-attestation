import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFunctionData, encodeFunctionData, getAddress, parseAbi, zeroAddress, type Hex } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-set-verifier-call.cjs', import.meta.url));
const abi = parseAbi(['function setVerifier(address _newVerifier)']);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function decodeCalldata(calldata: string) {
  return decodeFunctionData({ abi, data: calldata as Hex });
}

describe('encode-set-verifier-call example CLI', () => {
  it('prints usage for help and rejects malformed arguments without stdout', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-set-verifier-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [
      ['--unknown'],
      [''],
      ['0x' + '11'.repeat(20), 'extra'],
      ['0x1234'],
      ['not-an-address'],
    ]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/Usage: node examples\/encode-set-verifier-call\.cjs|Invalid arguments:/);
    }
  });

  it('encodes a sample verifier address without arguments', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const expectedVerifier = getAddress('0x' + '11'.repeat(20));
    const output = JSON.parse(result.stdout) as { verifier: string; calldata: Hex };
    expect(output.verifier).toBe(expectedVerifier);
    expect(output.calldata).toBe(encodeFunctionData({
      abi,
      functionName: 'setVerifier',
      args: [expectedVerifier],
    }));
    const decoded = decodeCalldata(output.calldata);
    expect(decoded.functionName).toBe('setVerifier');
    expect(decoded.args).toEqual([expectedVerifier]);
  });

  it('normalizes a custom address to its EIP-55 checksum and encodes setVerifier', () => {
    const lower = ('0x' + 'ab'.repeat(20)) as Hex;
    const result = run([lower]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const expectedVerifier = getAddress(lower);
    const output = JSON.parse(result.stdout) as { verifier: string; calldata: Hex };
    expect(output.verifier).toBe(expectedVerifier);
    const decoded = decodeCalldata(output.calldata);
    expect(decoded.functionName).toBe('setVerifier');
    expect(decoded.args).toEqual([expectedVerifier]);
  });

  it('rejects the zero address because the registry refuses it', () => {
    const result = run([zeroAddress]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('verifier must not be the zero address');
  });
});
