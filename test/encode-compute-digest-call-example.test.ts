import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeFunctionData, encodeFunctionData, toFunctionSelector } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/encode-compute-digest-call.cjs', import.meta.url));

const ABI = [{
  type: 'function',
  name: 'computeAttestationDigest',
  stateMutability: 'pure',
  inputs: [
    { name: 'agentId', type: 'bytes32' },
    { name: 'stateHash', type: 'bytes32' },
    { name: 'epoch', type: 'uint256' },
    { name: 'receiptHash', type: 'bytes32' },
  ],
  outputs: [{ name: '', type: 'bytes32' }],
}];

const sample = {
  agentId: `0x${'aa'.repeat(32)}`,
  stateHash: `0x${'bb'.repeat(32)}`,
  computationEpoch: '42',
  x402ReceiptHash: `0x${'cc'.repeat(32)}`,
};

function run(args: string[], cwd?: string) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

function withInput(contents: string, callback: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-digest-call-'));
  try {
    const path = join(dir, 'proof.json');
    writeFileSync(path, contents);
    callback(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('computeAttestationDigest calldata CLI', () => {
  it('encodes the deterministic sample and round-trips through ABI decoding', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const output = JSON.parse(result.stdout);
    expect(output.functionName).toBe('computeAttestationDigest');
    expect(output.args).toEqual([sample.agentId, sample.stateHash, '42', sample.x402ReceiptHash]);
    expect(output.calldata.startsWith(toFunctionSelector('computeAttestationDigest(bytes32,bytes32,uint256,bytes32)')))
      .toBe(true);
    expect(output.calldata).toBe(encodeFunctionData({
      abi: ABI,
      functionName: 'computeAttestationDigest',
      args: [sample.agentId, sample.stateHash, 42n, sample.x402ReceiptHash],
    }));
    const decoded = decodeFunctionData({ abi: ABI, data: output.calldata });
    expect(decoded.functionName).toBe('computeAttestationDigest');
    expect(decoded.args).toEqual([sample.agentId, sample.stateHash, 42n, sample.x402ReceiptHash]);
  });

  it('accepts a proof JSON file and ignores unrelated proof fields', () => {
    const proof = {
      ...sample,
      computationEpoch: (2n ** 256n - 1n).toString(),
      zkProof: '0x1234',
      timestamp: 1700000000000,
    };
    withInput(JSON.stringify(proof), (path) => {
      const result = run([path]);
      expect(result.status).toBe(0);
      const output = JSON.parse(result.stdout);
      expect(output.args[2]).toBe((2n ** 256n - 1n).toString());
      expect(decodeFunctionData({ abi: ABI, data: output.calldata }).args[2]).toBe(2n ** 256n - 1n);
    });
  });

  it.each([
    { label: 'epoch zero', patch: { computationEpoch: '0' }, message: /canonical positive decimal/ },
    { label: 'epoch with leading zero', patch: { computationEpoch: '042' }, message: /canonical positive decimal/ },
    { label: 'epoch as number', patch: { computationEpoch: 42 }, message: /canonical positive decimal/ },
    { label: 'epoch above uint256', patch: { computationEpoch: (2n ** 256n).toString() }, message: /at most 2\^256 - 1/ },
    { label: 'short state hash', patch: { stateHash: '0x1234' }, message: /stateHash must be a 32-byte hex/ },
    { label: 'zero agent id', patch: { agentId: `0x${'00'.repeat(32)}` }, message: /zero sentinel/ },
    { label: 'zero state hash', patch: { stateHash: `0x${'00'.repeat(32)}` }, message: /zero sentinel/ },
  ])('rejects $label', ({ patch, message }) => {
    withInput(JSON.stringify({ ...sample, ...patch }), (path) => {
      const result = run([path]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(message);
    });
  });

  it('rejects non-object JSON input', () => {
    withInput('[]', (path) => {
      const result = run([path]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/proof input must be a JSON object/);
    });
  });

  it.each([
    { args: ['--help'], status: 0 },
    { args: ['-h'], status: 0 },
    { args: ['--output'], status: 2 },
    { args: ['--help', 'proof.json'], status: 2 },
    { args: ['proof.json', 'extra.json'], status: 2 },
  ])('prints usage for $args', ({ args, status }) => {
    const result = run(args);
    expect(result.status).toBe(status);
    expect(status === 0 ? result.stdout : result.stderr).toMatch(/^Usage: node examples\/encode-compute-digest-call\.cjs/);
    expect(status === 0 ? result.stderr : result.stdout).toBe('');
  });
});
