import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashTypedData } from 'viem';
import { beforeAll, describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/compute-x402-receipt-hash.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

const sampleDomain = {
  name: 'USDC',
  version: '2',
  chainId: 84532,
  verifyingContract: '0x036cbd53842c5426634e7929541ec2318f3dcf7e' as const,
};

const sampleAuthorization = {
  from: '0x1111111111111111111111111111111111111111' as const,
  to: '0x2222222222222222222222222222222222222222' as const,
  value: 250000n,
  validAfter: 0n,
  validBefore: 1767225600n,
  nonce: `0x${'aa'.repeat(32)}` as const,
};

const sampleProof = {
  agentId: `0x${'11'.repeat(32)}` as const,
  stateHash: `0x${'22'.repeat(32)}` as const,
  computationEpoch: 7n,
  zkProof: '0xabcd' as const,
};

const expectedReceiptHash = hashTypedData({
  domain: sampleDomain,
  types: {
    TransferWithAuthorization: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'validAfter', type: 'uint256' },
      { name: 'validBefore', type: 'uint256' },
      { name: 'nonce', type: 'bytes32' },
    ],
  },
  primaryType: 'TransferWithAuthorization',
  message: sampleAuthorization,
});

const sampleInput = {
  domain: { ...sampleDomain },
  authorization: {
    from: sampleAuthorization.from,
    to: sampleAuthorization.to,
    value: '250000',
    validAfter: '0',
    validBefore: '1767225600',
    nonce: sampleAuthorization.nonce,
  },
  proof: {
    agentId: sampleProof.agentId,
    stateHash: sampleProof.stateHash,
    computationEpoch: '7',
    zkProof: sampleProof.zkProof,
  },
};

function withTempJson(value: unknown, fn: (file: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-x402-receipt-'));
  try {
    const file = join(dir, 'authorization.json');
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('compute-x402-receipt-hash example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/compute-x402-receipt-hash\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/compute-x402-receipt-hash\.cjs/);
    }
  });

  it('computes the sample authorization digest and binds it into the attestation proof', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const relay = new KiteZKAttestationRelay();
    const proof = { ...sampleProof, x402ReceiptHash: expectedReceiptHash };
    const lines = [
      `x402 receipt hash: ${expectedReceiptHash.toLowerCase()}`,
      `attestation digest: ${relay.computeAttestationDigest(proof)}`,
      'verifier public inputs:',
      `  agentId: ${sampleProof.agentId}`,
      `  stateHash: ${sampleProof.stateHash}`,
      '  computationEpoch: 7',
      `  x402ReceiptHash: ${expectedReceiptHash.toLowerCase()}`,
    ];
    expect(result.stdout).toBe(`${lines.join('\n')}\n`);
  });

  it('prints only the receipt hash when the input has no proof', () => {
    const { proof: _proof, ...input } = sampleInput;
    withTempJson(input, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toBe(`x402 receipt hash: ${expectedReceiptHash.toLowerCase()}\n`);
    });
  });

  it('accepts numeric JSON fields and changes the hash when the amount changes', () => {
    const numeric = {
      domain: { ...sampleDomain, chainId: 84532 },
      authorization: {
        ...sampleInput.authorization,
        value: 500000,
        validAfter: 0,
        validBefore: 1767225600,
      },
    };
    withTempJson(numeric, (file) => {
      const result = run([file]);
      expect(result.status).toBe(0);
      const hash = result.stdout.trim().replace('x402 receipt hash: ', '');
      expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(hash).not.toBe(expectedReceiptHash.toLowerCase());
      const expected = hashTypedData({
        domain: sampleDomain,
        types: {
          TransferWithAuthorization: [
            { name: 'from', type: 'address' },
            { name: 'to', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'validAfter', type: 'uint256' },
            { name: 'validBefore', type: 'uint256' },
            { name: 'nonce', type: 'bytes32' },
          ],
        },
        primaryType: 'TransferWithAuthorization',
        message: { ...sampleAuthorization, value: 500000n },
      });
      expect(hash).toBe(expected.toLowerCase());
    });
  });

  it.each([
    ['non-object input', '[]', /input must be a JSON object/],
    ['missing domain', { ...sampleInput, domain: null }, /domain must be a JSON object/],
    ['empty domain name', { ...sampleInput, domain: { ...sampleDomain, name: ' ' } }, /domain\.name must be a non-empty string/],
    ['zero chainId', { ...sampleInput, domain: { ...sampleDomain, chainId: 0 } }, /domain\.chainId must be a positive decimal integer/],
    ['fractional chainId', { ...sampleInput, domain: { ...sampleDomain, chainId: 1.5 } }, /domain\.chainId must be a positive decimal integer/],
    ['invalid verifyingContract', { ...sampleInput, domain: { ...sampleDomain, verifyingContract: '0x1234' } }, /domain\.verifyingContract must be a 20-byte hex address/],
    ['non-object authorization', { ...sampleInput, authorization: [] }, /authorization must be a JSON object/],
    ['invalid sender', { ...sampleInput, authorization: { ...sampleInput.authorization, from: '0x1234' } }, /authorization\.from must be a 20-byte hex address/],
    ['short nonce', { ...sampleInput, authorization: { ...sampleInput.authorization, nonce: '0x1234' } }, /authorization\.nonce must be a 32-byte hex string/],
    ['negative value', { ...sampleInput, authorization: { ...sampleInput.authorization, value: '-1' } }, /authorization\.value must be a non-negative decimal integer/],
    ['fractional value', { ...sampleInput, authorization: { ...sampleInput.authorization, value: 1.5 } }, /authorization\.value must be a non-negative decimal integer/],
    ['value above uint256', { ...sampleInput, authorization: { ...sampleInput.authorization, value: (2n ** 256n).toString() } }, /authorization\.value must fit in uint256/],
    ['non-object proof', { ...sampleInput, proof: 'proof' }, /proof must be a JSON object/],
    ['short agentId', { ...sampleInput, proof: { ...sampleInput.proof, agentId: '0x1234' } }, /proof\.agentId must be a 32-byte hex string/],
    ['zero epoch', { ...sampleInput, proof: { ...sampleInput.proof, computationEpoch: '0' } }, /proof\.computationEpoch must be a positive decimal integer/],
    ['odd-length proof', { ...sampleInput, proof: { ...sampleInput.proof, zkProof: '0xabc' } }, /proof\.zkProof must be a non-empty hex string of whole bytes/],
  ])('rejects %s', (_label, input, message) => {
    withTempJson(input, (file) => {
      const result = run([file]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(message);
    });
  });

  it('exits 2 when the input file cannot be read or parsed', () => {
    withTempJson('{not json', (malformed) => {
      const result = run([malformed]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Unable to read authorization JSON:/);
    });
    const missing = join(tmpdir(), 'kite-x402-receipt-missing-file.json');
    const result = run([missing]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^Unable to read authorization JSON:/);
  });
});
