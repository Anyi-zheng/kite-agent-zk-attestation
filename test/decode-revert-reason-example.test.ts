import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeErrorResult, toFunctionSelector } from 'viem';

const script = fileURLToPath(new URL('../examples/decode-revert-reason.cjs', import.meta.url));

const abi = [
  { type: 'error', name: 'Error', inputs: [{ name: 'reason', type: 'string' }] },
  { type: 'error', name: 'Panic', inputs: [{ name: 'code', type: 'uint256' }] },
  { type: 'error', name: 'InvalidProof', inputs: [] },
  {
    type: 'error',
    name: 'StaleComputationEpoch',
    inputs: [
      { name: 'provided', type: 'uint256' },
      { name: 'current', type: 'uint256' },
    ],
  },
  {
    type: 'error',
    name: 'AttestationAlreadyExists',
    inputs: [{ name: 'digest', type: 'bytes32' }],
  },
  { type: 'error', name: 'Unauthorized', inputs: [] },
  {
    type: 'error',
    name: 'InvalidVerifier',
    inputs: [{ name: 'verifierAddress', type: 'address' }],
  },
  { type: 'error', name: 'EmptyAgentId', inputs: [] },
  { type: 'error', name: 'EmptyStateHash', inputs: [] },
] as const;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-revert-reason example CLI', () => {
  it('prints usage for help and rejects unknown options or extra arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-revert-reason\.cjs/);
    expect(help.stderr).toBe('');

    const badOption = run(['--unknown']);
    expect(badOption.status).toBe(2);
    expect(badOption.stderr).toMatch(/^Usage: node examples\/decode-revert-reason\.cjs/);

    const extra = run(['0x12345678', '0x12345678']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/decode-revert-reason\.cjs/);
  });

  it('decodes the built-in StaleComputationEpoch sample', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe('StaleComputationEpoch(2, 1)');
  });

  it('decodes custom registry errors with arguments and selector-only errors', () => {
    const stale = run([encodeErrorResult({
      abi,
      errorName: 'StaleComputationEpoch',
      args: [9007199254740993n, 9007199254740992n],
    })]);
    expect(stale.status).toBe(0);
    expect(stale.stdout.trim()).toBe('StaleComputationEpoch(9007199254740993, 9007199254740992)');

    const powerful = run([encodeErrorResult({
      abi,
      errorName: 'InvalidVerifier',
      args: ['0x1111111111111111111111111111111111111111'],
    })]);
    expect(powerful.status).toBe(0);
    expect(powerful.stdout.trim()).toBe('InvalidVerifier(0x1111111111111111111111111111111111111111)');

    const exists = run([encodeErrorResult({
      abi,
      errorName: 'AttestationAlreadyExists',
      args: ['0x' + 'ab'.repeat(32)],
    })]);
    expect(exists.status).toBe(0);
    expect(exists.stdout.trim()).toBe(`AttestationAlreadyExists(0x${'ab'.repeat(32)})`);

    for (const name of ['InvalidProof', 'Unauthorized', 'EmptyAgentId', 'EmptyStateHash'] as const) {
      const result = run([toFunctionSelector(`${name}()`)]);
      expect(result.status).toBe(0);
      expect(result.stdout.trim()).toBe(`${name}()`);
    }
  });

  it('decodes standard Error(string) and Panic(uint256) reverts', () => {
    const error = run([encodeErrorResult({ abi, errorName: 'Error', args: ['boom'] })]);
    expect(error.status).toBe(0);
    expect(error.stdout.trim()).toBe('Error(boom)');

    const panic = run([encodeErrorResult({ abi, errorName: 'Panic', args: [0x11n] })]);
    expect(panic.status).toBe(0);
    expect(panic.stdout.trim()).toBe('Panic(17)');
  });

  it('rejects malformed revert data with exit code 2 and unknown selectors with exit code 1', () => {
    for (const data of ['0x', '0x123', 'not-hex', '0x1234', '0x12zz']) {
      const result = run([data]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/Invalid revert data/);
    }

    const unknown = run(['0xdeadbeef']);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toMatch(/Unable to decode revert data/);

    const truncated = run(['0xaabbccdd' + '00'.repeat(4)]);
    expect(truncated.status).toBe(1);
    expect(truncated.stderr).toMatch(/Unable to decode revert data/);
  });
});
