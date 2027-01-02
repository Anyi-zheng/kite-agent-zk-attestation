import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeFunctionData, getAddress, parseAbi } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-x402-transfer-call.cjs', import.meta.url));
const abi = parseAbi([
  'function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)',
]);
const MAX_UINT256 = 2n ** 256n - 1n;

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function writeJson(value: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'kite-x402-transfer-'));
  tempDirs.push(dir);
  const file = join(dir, 'authorization.json');
  writeFileSync(file, JSON.stringify(value));
  return file;
}

function sampleAuthorization() {
  return {
    from: '0x' + '11'.repeat(20),
    to: '0x' + '22'.repeat(20),
    value: '1000000',
    validAfter: '0',
    validBefore: '4102444800',
    nonce: '0x' + '11'.repeat(32),
    v: 27,
    r: '0x' + 'ab'.repeat(32),
    s: '0x' + 'cd'.repeat(32),
  };
}

function decodeCalldata(calldata: string) {
  const decoded = decodeFunctionData({ abi, data: calldata as `0x${string}` });
  expect(decoded.functionName).toBe('transferWithAuthorization');
  return decoded.args;
}

describe('encode-x402-transfer-call example CLI', () => {
  it('prints usage for help and rejects malformed CLI arguments without stdout', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-x402-transfer-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['a.json', 'extra'], ['-x']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/encode-x402-transfer-call\.cjs/);
    }
    const missing = run([join(tmpdir(), 'kite-x402-missing-file.json')]);
    expect(missing.status).toBe(2);
    expect(missing.stdout).toBe('');
    expect(missing.stderr).toMatch(/^Invalid authorization: unable to read authorization JSON:/);
  });

  it('encodes the deterministic sample authorization', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const args = decodeCalldata(report.calldata);
    expect(args[0]).toBe(getAddress('0x' + '11'.repeat(20)));
    expect(args[1]).toBe(getAddress('0x' + '22'.repeat(20)));
    expect(args[2]).toBe(1000000n);
    expect(args[3]).toBe(0n);
    expect(args[4]).toBe(4102444800n);
    expect(args[5]).toBe('0x' + '11'.repeat(32));
    expect(args[6]).toBe(27);
    expect(args[7]).toBe('0x' + 'ab'.repeat(32));
    expect(args[8]).toBe('0x' + 'cd'.repeat(32));
    expect(report.value).toBe('1000000');
  });

  it('encodes uint256 boundaries from a JSON file and normalizes addresses and hex casing', () => {
    const input = {
      from: '0x' + 'AA'.repeat(20),
      to: '0x' + 'bb'.repeat(20),
      value: MAX_UINT256.toString(),
      validAfter: MAX_UINT256.toString(),
      validBefore: MAX_UINT256.toString(),
      nonce: '0x' + 'AB'.repeat(32),
      v: 28,
      r: '0x' + 'CD'.repeat(32),
      s: '0x' + 'EF'.repeat(32),
    };
    const result = run([writeJson(input)]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    expect(report.from).toBe(getAddress(input.from));
    expect(report.to).toBe(getAddress(input.to));
    expect(report.value).toBe(MAX_UINT256.toString());
    expect(report.validAfter).toBe(MAX_UINT256.toString());
    expect(report.validBefore).toBe(MAX_UINT256.toString());
    expect(report.nonce).toBe(input.nonce.toLowerCase());
    expect(report.v).toBe(28);
    expect(report.r).toBe(input.r.toLowerCase());
    expect(report.s).toBe(input.s.toLowerCase());
    const args = decodeCalldata(report.calldata);
    expect(args[2]).toBe(MAX_UINT256);
    expect(args[3]).toBe(MAX_UINT256);
    expect(args[4]).toBe(MAX_UINT256);
    expect(args[5]).toBe(input.nonce.toLowerCase());
    expect(args[6]).toBe(28);
  });

  it('accepts safe integer JSON numbers for uint256 fields', () => {
    const input = { ...sampleAuthorization(), value: 0, validAfter: 0, validBefore: 4102444800 };
    const result = run([writeJson(input)]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.value).toBe('0');
    const args = decodeCalldata(report.calldata);
    expect(args[2]).toBe(0n);
    expect(args[4]).toBe(4102444800n);
  });

  it('rejects invalid authorization objects without writing to stdout', () => {
    const cases: Array<[string, unknown]> = [
      ['not an object', []],
      ['unknown field', { ...sampleAuthorization(), validUntil: '1' }],
      ['bad from address', { ...sampleAuthorization(), from: '0x1234' }],
      ['bad to address', { ...sampleAuthorization(), to: '0x' + 'zz'.repeat(20) }],
      ['negative value', { ...sampleAuthorization(), value: '-1' }],
      ['fractional value', { ...sampleAuthorization(), value: 1.5 }],
      ['value out of uint256', { ...sampleAuthorization(), value: (MAX_UINT256 + 1n).toString() }],
      ['leading zero value', { ...sampleAuthorization(), value: '01' }],
      ['bad nonce', { ...sampleAuthorization(), nonce: '0x1234' }],
      ['bad v', { ...sampleAuthorization(), v: 29 }],
      ['string v', { ...sampleAuthorization(), v: '27' }],
      ['bad r', { ...sampleAuthorization(), r: '0x' + 'ab'.repeat(31) }],
      ['bad s', { ...sampleAuthorization(), s: 123 }],
      ['missing field', { ...sampleAuthorization(), validBefore: undefined }],
    ];
    for (const [label, input] of cases) {
      const result = run([writeJson(input)]);
      expect(result.status, label).toBe(2);
      expect(result.stdout, label).toBe('');
      expect(result.stderr, label).toMatch(/^Invalid authorization:/);
    }
  });
});
