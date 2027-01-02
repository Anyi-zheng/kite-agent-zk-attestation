import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFunctionData, toFunctionSelector } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const require = createRequire(import.meta.url);
const {
  ANCHOR_ATTESTATION_ABI,
  SAMPLE_PROOFS,
  parseProofsDocument,
  buildBatchAnchorCalls,
} = require('../examples/encode-batch-anchor-calls.cjs');

const script = fileURLToPath(new URL('../examples/encode-batch-anchor-calls.cjs', import.meta.url));
const ZERO_BYTES32 = `0x${'0'.repeat(64)}`;

describe('examples/encode-batch-anchor-calls', () => {
  it('encodes one deterministic anchorAttestation call per sample proof', () => {
    const relay = new KiteZKAttestationRelay();
    const batch = buildBatchAnchorCalls(SAMPLE_PROOFS);

    expect(batch.function).toBe('anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes)');
    expect(batch.selector).toBe(toFunctionSelector('anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes)'));
    expect(batch.count).toBe(2);
    expect(batch.calls).toHaveLength(2);

    batch.calls.forEach((call: { index: number; agentId: string; computationEpoch: string; attestationDigest: string; calldata: string }, index: number) => {
      const raw = SAMPLE_PROOFS[index];
      const proof = { ...raw, computationEpoch: BigInt(raw.computationEpoch) };
      expect(call.index).toBe(index);
      expect(call.agentId).toBe(raw.agentId);
      expect(call.computationEpoch).toBe(raw.computationEpoch);
      expect(call.attestationDigest).toBe(relay.computeAttestationDigest(proof));
      expect(call.calldata.startsWith(batch.selector)).toBe(true);

      const decoded = decodeFunctionData({ abi: ANCHOR_ATTESTATION_ABI, data: call.calldata });
      expect(decoded.functionName).toBe('anchorAttestation');
      expect(decoded.args).toEqual([
        raw.agentId,
        raw.stateHash,
        BigInt(raw.computationEpoch),
        raw.x402ReceiptHash,
        raw.zkProof,
      ]);
    });
  });

  it('preserves order, duplicates, casing and uint256 epochs from a proofs document', () => {
    const maxEpoch = ((1n << 256n) - 1n).toString(10);
    const proofs = [
      { ...SAMPLE_PROOFS[0], computationEpoch: maxEpoch, agentId: `0x${'AB'.repeat(32)}` },
      { ...SAMPLE_PROOFS[0], computationEpoch: '1', timestamp: 1 },
      { ...SAMPLE_PROOFS[0], computationEpoch: '1', timestamp: 1 },
    ];
    const batch = buildBatchAnchorCalls({ proofs });

    expect(batch.count).toBe(3);
    expect(batch.calls.map((call: { agentId: string }) => call.agentId)).toEqual([
      `0x${'AB'.repeat(32)}`,
      SAMPLE_PROOFS[0].agentId,
      SAMPLE_PROOFS[0].agentId,
    ]);
    expect(batch.calls[0].computationEpoch).toBe(maxEpoch);
    expect(batch.calls[1].attestationDigest).toBe(batch.calls[2].attestationDigest);
  });

  it('accepts arrays directly and rejects non-batch documents', () => {
    expect(parseProofsDocument(SAMPLE_PROOFS)).toBe(SAMPLE_PROOFS);
    expect(() => parseProofsDocument(null)).toThrow(/JSON array/);
    expect(() => parseProofsDocument({})).toThrow(/JSON array/);
    expect(() => parseProofsDocument([SAMPLE_PROOFS[0]])).not.toThrow();
    expect(() => buildBatchAnchorCalls([])).toThrow(/must not be empty/);
  });

  it.each([
    [null, /proofs\[0\] must be a JSON object/],
    [[], /proofs\[0\] must be a JSON object/],
    [{ ...SAMPLE_PROOFS[0], agentId: '0x1234' }, /agentId must be a 32-byte hex string/],
    [{ ...SAMPLE_PROOFS[0], agentId: ZERO_BYTES32 }, /agentId must not be the zero sentinel/],
    [{ ...SAMPLE_PROOFS[0], stateHash: ZERO_BYTES32 }, /stateHash must not be the zero sentinel/],
    [{ ...SAMPLE_PROOFS[0], x402ReceiptHash: '0xzz' }, /x402ReceiptHash must be a 32-byte hex string/],
    [{ ...SAMPLE_PROOFS[0], zkProof: '0x' }, /zkProof must be a non-empty hex string of whole bytes/],
    [{ ...SAMPLE_PROOFS[0], zkProof: '0xabc' }, /zkProof must be a non-empty hex string of whole bytes/],
    [{ ...SAMPLE_PROOFS[0], computationEpoch: '0' }, /canonical positive decimal string/],
    [{ ...SAMPLE_PROOFS[0], computationEpoch: '01' }, /canonical positive decimal string/],
    [{ ...SAMPLE_PROOFS[0], computationEpoch: 1 }, /canonical positive decimal string/],
    [
      { ...SAMPLE_PROOFS[0], computationEpoch: '115792089237316195423570985008687907853269984665640564039457584007913129639936' },
      /must fit in uint256/,
    ],
    [{ ...SAMPLE_PROOFS[0], timestamp: 0 }, /timestamp must be a positive safe integer/],
    [{ ...SAMPLE_PROOFS[0], timestamp: 1.5 }, /timestamp must be a positive safe integer/],
  ])('rejects malformed proof input %#', (proof, message) => {
    expect(() => buildBatchAnchorCalls([proof])).toThrow(message);
  });

  it('supports sample, file, help and error CLI modes', () => {
    const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/encode-batch-anchor-calls\.cjs/);
    expect(help.stderr).toBe('');

    const sample = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(sample.status).toBe(0);
    expect(sample.stderr).toBe('');
    expect(JSON.parse(sample.stdout)).toEqual(buildBatchAnchorCalls(SAMPLE_PROOFS));

    const dir = mkdtempSync(join(tmpdir(), 'kite-anchor-calls-'));
    try {
      const file = join(dir, 'proofs.json');
      writeFileSync(file, JSON.stringify({ proofs: [SAMPLE_PROOFS[1]] }));
      const fromFile = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      expect(fromFile.status).toBe(0);
      expect(fromFile.stderr).toBe('');
      expect(JSON.parse(fromFile.stdout)).toEqual(buildBatchAnchorCalls([SAMPLE_PROOFS[1]]));

      const invalid = join(dir, 'invalid.json');
      writeFileSync(invalid, JSON.stringify([{ ...SAMPLE_PROOFS[0], zkProof: '0x' }]));
      const badProof = spawnSync(process.execPath, [script, invalid], { encoding: 'utf8' });
      expect(badProof.status).toBe(1);
      expect(badProof.stderr).toMatch(/Encode failed: .*zkProof/);

      const missing = spawnSync(process.execPath, [script, join(dir, 'missing.json')], { encoding: 'utf8' });
      expect(missing.status).toBe(1);
      expect(missing.stderr).toMatch(/Encode failed:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const badArgs = spawnSync(process.execPath, [script, '--unknown'], { encoding: 'utf8' });
    expect(badArgs.status).toBe(2);
    expect(badArgs.stderr).toContain('Usage:');

    const tooMany = spawnSync(process.execPath, [script, 'a.json', 'b.json'], { encoding: 'utf8' });
    expect(tooMany.status).toBe(2);
    expect(tooMany.stderr).toContain('Usage:');
  });
});
