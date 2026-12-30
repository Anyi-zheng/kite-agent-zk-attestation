import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFunctionData, parseAbi } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-registry-getter-call.cjs', import.meta.url));

const ABI = parseAbi([
  'function attestations(bytes32 digest) view returns (bytes32 agentId, bytes32 stateHash, uint256 computationEpoch, uint256 timestamp, address attestor, bytes32 x402ReceiptHash)',
  'function agentLatestEpoch(bytes32 agentId) view returns (uint256)',
  'function agentOperator(bytes32 agentId) view returns (address)',
]);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('encode-registry-getter-call example CLI', () => {
  it('prints usage and rejects malformed invocations with exit code 2', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/encode-registry-getter-call\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [
      ['unknownGetter', `0x${'11'.repeat(32)}`],
      ['agentOperator'],
      ['agentOperator', `0x${'11'.repeat(32)}`, 'extra'],
      ['--help', 'extra'],
    ]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr.length).toBeGreaterThan(0);
    }
  });

  it('prints encoded calldata for all three getters using the sample identifier', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const report = JSON.parse(result.stdout) as Array<{
      getter: string;
      args: string[];
      calldata: string;
    }>;
    expect(report.map((entry) => entry.getter)).toEqual([
      'attestations',
      'agentLatestEpoch',
      'agentOperator',
    ]);

    const selectorBytes = new Set<string>();
    for (const entry of report) {
      expect(entry.args).toEqual([`0x${'11'.repeat(32)}`]);
      expect(entry.calldata).toMatch(/^0x[0-9a-f]{8}[0-9a-f]+$/);
      selectorBytes.add(entry.calldata.slice(0, 10));

      const decoded = decodeFunctionData({ abi: ABI, data: entry.calldata as `0x${string}` });
      expect(decoded.functionName).toBe(entry.getter);
      expect(decoded.args).toEqual([`0x${'11'.repeat(32)}`]);
    }
    expect(selectorBytes.size).toBe(3);
  });

  it('encodes a custom identifier and normalizes bytes32 hex casing', () => {
    const mixedCase = `0x${'AbCd'.repeat(16)}`;
    for (const getter of ['attestations', 'agentLatestEpoch', 'agentOperator']) {
      const result = run([getter, mixedCase]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const report = JSON.parse(result.stdout) as { getter: string; args: string[]; calldata: string };
      expect(report.getter).toBe(getter);
      expect(report.args).toEqual([mixedCase.toLowerCase()]);

      const decoded = decodeFunctionData({ abi: ABI, data: report.calldata as `0x${string}` });
      expect(decoded.functionName).toBe(getter);
      expect(decoded.args).toEqual([mixedCase.toLowerCase()]);
    }
  });

  it('rejects identifiers that are not 32-byte hex strings', () => {
    const invalid = [
      '',
      '0x',
      `0x${'11'.repeat(31)}`,
      `0x${'11'.repeat(33)}`,
      `0x${'zz'.repeat(32)}`,
      `${'11'.repeat(32)}`,
    ];
    for (const identifier of invalid) {
      const result = run(['attestations', identifier]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('identifier must be a 32-byte hex string');
    }
  });
});
