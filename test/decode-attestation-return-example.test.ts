import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeFunctionResult } from 'viem';

const require = createRequire(import.meta.url);
const {
  ATTESTATION_READ_ABI,
  createSampleReturnData,
  decodeAttestationReturn,
} = require('../examples/decode-attestation-return.cjs');

const script = fileURLToPath(new URL('../examples/decode-attestation-return.cjs', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const AGENT_ID = `0x${'11'.repeat(32)}`;
const STATE_HASH = `0x${'22'.repeat(32)}`;
const RECEIPT_HASH = `0x${'44'.repeat(32)}`;
const ATTESTOR = `0x${'33'.repeat(20)}`;

describe('decode-attestation-return example CLI', () => {
  it('decodes the sample attestations(bytes32) return value with lossless epochs', () => {
    const result = decodeAttestationReturn('attestations', createSampleReturnData());
    expect(result).toEqual({
      agentId: AGENT_ID,
      stateHash: STATE_HASH,
      computationEpoch: '9007199254740993',
      timestamp: '1700000000',
      attestor: ATTESTOR,
      x402ReceiptHash: RECEIPT_HASH,
    });
  });

  it('decodes scalar getter return values', () => {
    const chainId = encodeFunctionResult({
      abi: ATTESTATION_READ_ABI,
      functionName: 'chainId',
      result: 2368n,
    });
    expect(decodeAttestationReturn('chainId', chainId)).toBe('2368');

    const owner = encodeFunctionResult({
      abi: ATTESTATION_READ_ABI,
      functionName: 'owner',
      result: ATTESTOR,
    });
    expect(decodeAttestationReturn('owner', owner)).toBe(ATTESTOR);

    const latestEpoch = encodeFunctionResult({
      abi: ATTESTATION_READ_ABI,
      functionName: 'agentLatestEpoch',
      result: 9007199254740993n,
    });
    expect(decodeAttestationReturn('agentLatestEpoch', latestEpoch)).toBe('9007199254740993');

    const operator = encodeFunctionResult({
      abi: ATTESTATION_READ_ABI,
      functionName: 'agentOperator',
      result: ATTESTOR,
    });
    expect(decodeAttestationReturn('agentOperator', operator)).toBe(ATTESTOR);
  });

  it('rejects unknown getters, malformed hex, and truncated return data', () => {
    expect(() => decodeAttestationReturn('balanceOf', '0x00')).toThrow(/Unknown read getter/);
    expect(() => decodeAttestationReturn('chainId', '0x0')).toThrow(/even-length hex/);
    expect(() => decodeAttestationReturn('chainId', '0xzz')).toThrow(/even-length hex/);
    expect(() => decodeAttestationReturn('attestations', '0x1234')).toThrow(/Unable to decode attestations/);
  });

  it('prints sample JSON, supports help, and uses exit codes for bad input', () => {
    const sample = run([]);
    expect(sample.status).toBe(0);
    expect(sample.stderr).toBe('');
    expect(JSON.parse(sample.stdout)).toEqual({
      functionName: 'attestations',
      result: {
        agentId: AGENT_ID,
        stateHash: STATE_HASH,
        computationEpoch: '9007199254740993',
        timestamp: '1700000000',
        attestor: ATTESTOR,
        x402ReceiptHash: RECEIPT_HASH,
      },
    });

    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-attestation-return\.cjs/);

    const missing = run(['chainId']);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toMatch(/^Usage: node examples\/decode-attestation-return\.cjs/);

    const bad = run(['chainId', '0x']);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/non-empty even-length hex/);
  });
});
