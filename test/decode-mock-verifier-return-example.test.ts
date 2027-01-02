import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeFunctionResult } from 'viem';

const require = createRequire(import.meta.url);
const {
  VERIFIER_READ_ABI,
  SAMPLE_OWNER,
  createSampleReturnData,
  decodeMockVerifierReturn,
} = require('../examples/decode-mock-verifier-return.cjs');

const script = fileURLToPath(new URL('../examples/decode-mock-verifier-return.cjs', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-mock-verifier-return example CLI', () => {
  it('decodes owner() and shouldPass() return values', () => {
    const ownerData = encodeFunctionResult({
      abi: VERIFIER_READ_ABI,
      functionName: 'owner',
      result: SAMPLE_OWNER,
    });
    expect(decodeMockVerifierReturn('owner', ownerData)).toBe(SAMPLE_OWNER);

    for (const value of [true, false]) {
      const data = encodeFunctionResult({
        abi: VERIFIER_READ_ABI,
        functionName: 'shouldPass',
        result: value,
      });
      expect(decodeMockVerifierReturn('shouldPass', data)).toBe(value);
    }
  });

  it('builds sample return data for both getters', () => {
    expect(decodeMockVerifierReturn('owner', createSampleReturnData('owner'))).toBe(SAMPLE_OWNER);
    expect(decodeMockVerifierReturn('shouldPass', createSampleReturnData('shouldPass'))).toBe(true);
    expect(() => createSampleReturnData('verifyProof')).toThrow(/Unknown read getter/);
  });

  it('rejects unknown getters, malformed hex, and truncated return data', () => {
    expect(() => decodeMockVerifierReturn('verifyProof', '0x00')).toThrow(/Unknown read getter/);
    expect(() => decodeMockVerifierReturn('owner', '0x0')).toThrow(/even-length hex/);
    expect(() => decodeMockVerifierReturn('shouldPass', '0xzz')).toThrow(/even-length hex/);
    expect(() => decodeMockVerifierReturn('owner', '0x1234')).toThrow(/Unable to decode owner/);
    expect(() => decodeMockVerifierReturn('shouldPass', null)).toThrow(/must be a hex string/);
  });

  it('prints sample JSON, supports help, and uses exit codes for bad input', () => {
    const sample = run([]);
    expect(sample.status).toBe(0);
    expect(sample.stderr).toBe('');
    const report = JSON.parse(sample.stdout);
    expect(report.owner.result).toBe(SAMPLE_OWNER);
    expect(report.owner.returnData).toBe(createSampleReturnData('owner'));
    expect(report.shouldPass.result).toBe(true);
    expect(report.shouldPass.returnData).toBe(createSampleReturnData('shouldPass'));

    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/decode-mock-verifier-return\.cjs/);
      expect(help.stderr).toBe('');
    }

    const decoded = run(['shouldPass', createSampleReturnData('shouldPass')]);
    expect(decoded.status).toBe(0);
    expect(JSON.parse(decoded.stdout)).toEqual({ functionName: 'shouldPass', result: true });

    for (const args of [['owner'], ['owner', '0x', 'extra']]) {
      const badArgs = run(args);
      expect(badArgs.status).toBe(2);
      expect(badArgs.stdout).toBe('');
      expect(badArgs.stderr).toMatch(/Usage/);
    }

    for (const args of [['balanceOf', '0x00'], ['owner', '0x1234']]) {
      const invalid = run(args);
      expect(invalid.status).toBe(1);
      expect(invalid.stdout).toBe('');
      expect(invalid.stderr.length).toBeGreaterThan(0);
    }
  });
});
