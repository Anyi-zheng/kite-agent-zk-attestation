import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeFunctionData, toFunctionSelector } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const require = createRequire(import.meta.url);
const {
  VERIFY_PROOF_ABI,
  SAMPLE_PROOF,
  buildVerifyProofCall,
  decodeVerifyProofCall,
} = require('../examples/encode-verify-proof-call.cjs');

const script = fileURLToPath(new URL('../examples/encode-verify-proof-call.cjs', import.meta.url));
const ZERO_BYTES32 = `0x${'0'.repeat(64)}`;

describe('examples/encode-verify-proof-call', () => {
  it('matches relay public input ordering and direct viem calldata encoding', () => {
    const relay = new KiteZKAttestationRelay();
    const publicInputs = relay.generateVerifierPublicInputs({
      agentId: SAMPLE_PROOF.agentId,
      stateHash: SAMPLE_PROOF.stateHash,
      computationEpoch: 42n,
      x402ReceiptHash: SAMPLE_PROOF.x402ReceiptHash,
      zkProof: SAMPLE_PROOF.zkProof,
    });
    const expected = encodeFunctionData({
      abi: VERIFY_PROOF_ABI,
      functionName: 'verifyProof',
      args: [
        SAMPLE_PROOF.zkProof,
        [
          BigInt(publicInputs[0]),
          BigInt(publicInputs[1]),
          BigInt(publicInputs[2]),
          BigInt(publicInputs[3]),
        ],
      ],
    });

    const call = buildVerifyProofCall(SAMPLE_PROOF);
    expect(call.calldata).toBe(expected);
    expect(call.selector).toBe(toFunctionSelector('verifyProof(bytes,uint256[4])'));
    expect(call.calldata.startsWith(call.selector)).toBe(true);
    expect(call.publicInputs).toEqual([
      SAMPLE_PROOF.agentId,
      SAMPLE_PROOF.stateHash,
      '42',
      SAMPLE_PROOF.x402ReceiptHash,
    ]);
  });

  it('decodes calldata back into the original proof and canonical bytes32 inputs', () => {
    const call = buildVerifyProofCall(SAMPLE_PROOF);
    expect(decodeVerifyProofCall(call.calldata)).toEqual({
      zkProof: SAMPLE_PROOF.zkProof,
      agentId: SAMPLE_PROOF.agentId,
      stateHash: SAMPLE_PROOF.stateHash,
      computationEpoch: '42',
      x402ReceiptHash: SAMPLE_PROOF.x402ReceiptHash,
    });

    const zeroReceipt = buildVerifyProofCall({
      ...SAMPLE_PROOF,
      x402ReceiptHash: ZERO_BYTES32,
    });
    expect(decodeVerifyProofCall(zeroReceipt.calldata).x402ReceiptHash).toBe(ZERO_BYTES32);
  });

  it.each([
    [{ ...SAMPLE_PROOF, agentId: '0x1234' }, /agentId must be a 32-byte hex string/],
    [{ ...SAMPLE_PROOF, agentId: ZERO_BYTES32 }, /agentId must not be the zero sentinel/],
    [{ ...SAMPLE_PROOF, stateHash: ZERO_BYTES32 }, /stateHash must not be the zero sentinel/],
    [{ ...SAMPLE_PROOF, x402ReceiptHash: '0xzz' }, /x402ReceiptHash must be a 32-byte hex string/],
    [{ ...SAMPLE_PROOF, zkProof: '0x' }, /zkProof must be a non-empty hex string of whole bytes/],
    [{ ...SAMPLE_PROOF, zkProof: '0xabc' }, /zkProof must be a non-empty hex string of whole bytes/],
    [{ ...SAMPLE_PROOF, computationEpoch: '0' }, /canonical positive decimal string/],
    [{ ...SAMPLE_PROOF, computationEpoch: '01' }, /canonical positive decimal string/],
    [{ ...SAMPLE_PROOF, computationEpoch: '-1' }, /canonical positive decimal string/],
    [{ ...SAMPLE_PROOF, computationEpoch: 42 }, /canonical positive decimal string/],
    [
      { ...SAMPLE_PROOF, computationEpoch: '115792089237316195423570985008687907853269984665640564039457584007913129639936' },
      /must fit in uint256/,
    ],
  ])('rejects malformed proof input %#', (input, message) => {
    expect(() => buildVerifyProofCall(input)).toThrow(message);
  });

  it('rejects non-object proof inputs and non-verifyProof calldata', () => {
    expect(() => buildVerifyProofCall(null)).toThrow(/JSON object/);
    expect(() => buildVerifyProofCall([])).toThrow(/JSON object/);
    expect(() => decodeVerifyProofCall('0x1234')).toThrow(/verifyProof/);
    expect(() => decodeVerifyProofCall('0xabc')).toThrow(/whole-byte hex/);
    const transfer = encodeFunctionData({
      abi: [{
        type: 'function',
        name: 'transfer',
        stateMutability: 'nonpayable',
        inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
      }],
      functionName: 'transfer',
      args: ['0x1111111111111111111111111111111111111111', 1n],
    });
    expect(() => decodeVerifyProofCall(transfer)).toThrow(/verifyProof/);
  });

  it('prints usage and supports sample, file, and decode CLI modes', () => {
    const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/encode-verify-proof-call\.cjs/);
    expect(help.stderr).toBe('');

    const sample = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(sample.status).toBe(0);
    expect(sample.stderr).toBe('');
    const sampleCall = JSON.parse(sample.stdout);
    expect(sampleCall).toEqual(buildVerifyProofCall(SAMPLE_PROOF));

    const decoded = spawnSync(process.execPath, [script, '--decode', sampleCall.calldata], { encoding: 'utf8' });
    expect(decoded.status).toBe(0);
    expect(decoded.stderr).toBe('');
    expect(JSON.parse(decoded.stdout)).toEqual(decodeVerifyProofCall(sampleCall.calldata));

    const cwd = mkdtempSync(join(tmpdir(), 'kite-verify-call-'));
    try {
      const file = join(cwd, 'proof.json');
      writeFileSync(file, JSON.stringify({ ...SAMPLE_PROOF, computationEpoch: '9007199254740993' }));
      const fromFile = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      expect(fromFile.status).toBe(0);
      expect(fromFile.stderr).toBe('');
      expect(JSON.parse(fromFile.stdout).publicInputs[2]).toBe('9007199254740993');

      writeFileSync(file, '{}');
      const invalid = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      expect(invalid.status).toBe(1);
      expect(invalid.stderr).toMatch(/Encode failed: agentId/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }

    for (const args of [['--bogus'], ['--decode'], ['--decode', '0x1234', 'extra'], ['proof.json', 'extra']]) {
      const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/encode-verify-proof-call\.cjs/);
    }

    const badDecode = spawnSync(process.execPath, [script, '--decode', '0x1234'], { encoding: 'utf8' });
    expect(badDecode.status).toBe(1);
    expect(badDecode.stderr).toMatch(/Decode failed: calldata is not a valid verifyProof/);
  });
});
