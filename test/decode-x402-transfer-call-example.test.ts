import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeFunctionData, getAddress } from 'viem';

const script = fileURLToPath(new URL('../examples/decode-x402-transfer-call.cjs', import.meta.url));
const SELECTOR = '0xe3ee160e';
const ABI = [
  {
    type: 'function' as const,
    name: 'transferWithAuthorization' as const,
    stateMutability: 'nonpayable' as const,
    inputs: [
      { name: 'from', type: 'address' as const },
      { name: 'to', type: 'address' as const },
      { name: 'value', type: 'uint256' as const },
      { name: 'validAfter', type: 'uint256' as const },
      { name: 'validBefore', type: 'uint256' as const },
      { name: 'nonce', type: 'bytes32' as const },
      { name: 'v', type: 'uint8' as const },
      { name: 'r', type: 'bytes32' as const },
      { name: 's', type: 'bytes32' as const },
    ],
    outputs: [],
  },
];

const from = '0x' + '11'.repeat(20);
const to = '0x' + '22'.repeat(20);
const nonce = '0x' + 'ab'.repeat(32);
const r = '0x' + '01'.repeat(32);
const s = '0x' + 'fe'.repeat(32);

function encode(overrides: Record<string, unknown> = {}) {
  const values = {
    from,
    to,
    value: 123456789012345678901234567890n,
    validAfter: 0n,
    validBefore: 4102444800n,
    nonce,
    v: 28,
    r,
    s,
    ...overrides,
  };
  return encodeFunctionData({
    abi: ABI,
    functionName: 'transferWithAuthorization',
    args: [
      values.from,
      values.to,
      values.value,
      values.validAfter,
      values.validBefore,
      values.nonce,
      values.v,
      values.r,
      values.s,
    ] as never,
  });
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

let tempDir: string;

beforeAll(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'kite-decode-x402-'));
});

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('decode-x402-transfer-call example CLI', () => {
  it('decodes the built-in sample without arguments', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    expect(report).toEqual({
      functionName: 'transferWithAuthorization',
      selector: SELECTOR,
      from: getAddress(from),
      to: getAddress(to),
      value: '1000000',
      validAfter: '0',
      validBefore: '4102444800',
      nonce: '0x' + '11'.repeat(32),
      v: 27,
      r: '0x' + 'ab'.repeat(32),
      s: '0x' + 'cd'.repeat(32),
    });
  });

  it('prints usage for -h and --help without an error exit', () => {
    for (const flag of ['-h', '--help']) {
      const result = run([flag]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toMatch(/^Usage: node examples\/decode-x402-transfer-call\.cjs/);
    }
  });

  it('decodes raw calldata including uint256 extremes and normalizes addresses to EIP-55', () => {
    const letterFrom = '0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed';
    const letterTo = '0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359';
    const calldata = encode({
      from: letterFrom,
      to: getAddress(letterTo),
      value: (1n << 256n) - 1n,
      validBefore: 0n,
      nonce: '0x' + 'AB'.repeat(32),
      v: 28,
      r: '0x' + 'AB'.repeat(32),
      s: '0x' + 'CD'.repeat(32),
    });
    const result = run([calldata]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      functionName: 'transferWithAuthorization',
      selector: SELECTOR,
      from: getAddress(letterFrom),
      to: getAddress(letterTo),
      value: ((1n << 256n) - 1n).toString(10),
      validAfter: '0',
      validBefore: '0',
      nonce: '0x' + 'ab'.repeat(32),
      v: 28,
      r: '0x' + 'ab'.repeat(32),
      s: '0x' + 'cd'.repeat(32),
    });
  });

  it('reads calldata from a plain text file and a JSON file', () => {
    const calldata = encode();
    const textFile = join(tempDir, 'call.txt');
    writeFileSync(textFile, `${calldata}\n`);
    const fromText = run([textFile]);
    expect(fromText.status).toBe(0);
    expect(JSON.parse(fromText.stdout).value).toBe('123456789012345678901234567890');

    const jsonFile = join(tempDir, 'call.json');
    writeFileSync(jsonFile, JSON.stringify({ calldata }));
    const fromJson = run([jsonFile]);
    expect(fromJson.status).toBe(0);
    expect(JSON.parse(fromJson.stdout)).toEqual(JSON.parse(fromText.stdout));
  });

  it.each([
    { args: ['--unknown'], label: 'unknown flag' },
    { args: ['a', 'b'], label: 'extra argument' },
    { args: [''], label: 'empty argument' },
  ])('rejects $label with status 2 and usage', ({ args }) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^Usage: node examples\/decode-x402-transfer-call\.cjs/);
    expect(result.stdout).toBe('');
  });

  it('reports file and JSON input errors with status 2', () => {
    const missing = run([join(tempDir, 'missing.txt')]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('Unable to read calldata file');

    const emptyFile = join(tempDir, 'empty.txt');
    writeFileSync(emptyFile, '  \n');
    const empty = run([emptyFile]);
    expect(empty.status).toBe(2);
    expect(empty.stderr).toContain('calldata file is empty');

    const brokenJson = join(tempDir, 'broken.json');
    writeFileSync(brokenJson, '{"calldata":');
    const broken = run([brokenJson]);
    expect(broken.status).toBe(2);
    expect(broken.stderr).toContain('Unable to parse calldata JSON');

    const missingField = join(tempDir, 'missing-field.json');
    writeFileSync(missingField, '{"other":1}');
    const noField = run([missingField]);
    expect(noField.status).toBe(2);
    expect(noField.stderr).toContain('unexpected field: other');

    const wrongType = join(tempDir, 'wrong-type.json');
    writeFileSync(wrongType, '{"calldata":123}');
    const wrongTypeResult = run([wrongType]);
    expect(wrongTypeResult.status).toBe(2);
    expect(wrongTypeResult.stderr).toContain('string "calldata" field');
  });

  it.each([
    { name: 'wrong selector', calldata: '0xdeadbeef' + encode().slice(10), message: 'selector' },
    { name: 'short calldata', calldata: encode().slice(0, -2), message: '292 bytes' },
    { name: 'trailing byte', calldata: encode() + '00', message: '292 bytes' },
    { name: 'odd hex length', calldata: '0x123', message: 'even-length hex' },
    { name: 'non-hex characters', calldata: '0x' + 'zz'.repeat(292), message: 'even-length hex' },
    { name: 'uppercase prefix', calldata: '0X' + encode().slice(2), message: '0x-prefixed' },
  ])('rejects $name with status 1', ({ calldata, message }) => {
    const result = run([calldata]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Invalid transferWithAuthorization calldata');
    expect(result.stderr).toContain(message);
  });
});
