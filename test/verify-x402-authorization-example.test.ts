import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const example = require('../examples/verify-x402-authorization.cjs') as {
  SAMPLE_AUTHORIZATION: Record<string, any>;
  normalizeAuthorization: (raw: unknown, nowOverride?: unknown) => Record<string, any>;
  verifyAuthorization: (raw: unknown, nowOverride?: unknown) => Promise<Record<string, any>>;
};
const scriptPath = fileURLToPath(new URL('../examples/verify-x402-authorization.cjs', import.meta.url));
const tempDir = mkdtempSync(join(tmpdir(), 'kite-x402-auth-'));

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function runCli(...args: string[]) {
  return spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' });
}

function sample(overrides: {
  domain?: Record<string, unknown>;
  authorization?: Record<string, unknown>;
  now?: unknown;
  signature?: unknown;
} = {}) {
  return {
    ...example.SAMPLE_AUTHORIZATION,
    ...overrides,
    domain: { ...example.SAMPLE_AUTHORIZATION.domain, ...overrides.domain },
    authorization: { ...example.SAMPLE_AUTHORIZATION.authorization, ...overrides.authorization },
  };
}

describe('verify-x402-authorization example', () => {
  it('verifies the built-in sample signature and validity window', async () => {
    const result = await example.verifyAuthorization(example.SAMPLE_AUTHORIZATION);
    expect(result).toMatchObject({
      valid: true,
      signatureValid: true,
      signer: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      expectedSigner: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      withinValidityWindow: true,
      now: 1767225600,
      validAfter: '0',
      validBefore: '4102444800',
      nonce: `0x${'ab'.repeat(32)}`,
    });
    expect(result.domain).toEqual({
      name: 'Kite USD',
      version: '1',
      chainId: 2368,
      verifyingContract: '0x2222222222222222222222222222222222222222',
    });
    expect(result.authorization).toEqual({
      from: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      to: '0x3333333333333333333333333333333333333333',
      value: '1000000',
    });
  });

  it('normalizes uppercase hex and accepts safe integer uint fields', async () => {
    const result = await example.verifyAuthorization(sample({
      authorization: {
        value: 1000000,
        validAfter: 0,
        validBefore: 4102444800,
        nonce: `0x${'AB'.repeat(32)}`,
      },
      signature: `0x${example.SAMPLE_AUTHORIZATION.signature.slice(2).toUpperCase()}`,
    }));
    expect(result.valid).toBe(true);
    expect(result.nonce).toBe(`0x${'ab'.repeat(32)}`);
    expect(result.signatureValid).toBe(true);
  });

  it('separates signature validity from the validity window boundaries', async () => {
    const atExpiry = await example.verifyAuthorization(sample({ now: 4102444800 }));
    expect(atExpiry.signatureValid).toBe(true);
    expect(atExpiry.withinValidityWindow).toBe(false);
    expect(atExpiry.valid).toBe(false);

    const justBeforeExpiry = await example.verifyAuthorization(sample({ now: 4102444799 }));
    expect(justBeforeExpiry.valid).toBe(true);

    const beforeStart = await example.verifyAuthorization(sample({
      authorization: { validAfter: '1767225601' },
      now: 1767225600,
    }));
    expect(beforeStart.withinValidityWindow).toBe(false);
    expect(beforeStart.valid).toBe(false);
  });

  it('rejects a mismatched signer and a tampered signature', async () => {
    // Signature produced by the sample signer over a message claiming a different `from`.
    const wrongFrom = await example.verifyAuthorization(sample({
      authorization: { from: '0x3333333333333333333333333333333333333333' },
      signature:
        '0x2bd68b8055fe5eb5b5755151aaf2366ec18594ea073ad8a9ecda7f46a80ebb0244a6d9f8282fc8b84b57dba1ed537177e50d01159d04d991f39e5f66cc2294301b',
    }));
    expect(wrongFrom.signatureValid).toBe(false);
    expect(wrongFrom.signer).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
    expect(wrongFrom.expectedSigner).toBe('0x3333333333333333333333333333333333333333');
    expect(wrongFrom.valid).toBe(false);

    const tampered = await example.verifyAuthorization(sample({
      signature: `${example.SAMPLE_AUTHORIZATION.signature.slice(0, -1)}0`,
    }));
    expect(tampered.signatureValid).toBe(false);
    expect(tampered.valid).toBe(false);
  });

  it('allows omitting now and uses the current time', async () => {
    const withoutNow = sample();
    delete (withoutNow as Record<string, unknown>).now;
    const result = await example.verifyAuthorization(withoutNow);
    expect(result.valid).toBe(true);
    expect(result.now).toBeGreaterThan(1767225600);
  });

  it('normalizes uint256 bounds and rejects malformed fields', () => {
    const max = (2n ** 256n - 1n).toString();
    const normalized = example.normalizeAuthorization(sample({
      authorization: { value: max, validAfter: '0', validBefore: max },
    }));
    expect(normalized.authorization.value).toBe(max);
    expect(normalized.authorization.validBefore).toBe(max);

    const cases: Array<[Record<string, any>, RegExp]> = [
      [{ ...sample(), extra: true }, /unexpected field: extra/],
      [sample({ domain: { extra: true } }), /domain has unexpected field: extra/],
      [sample({ domain: { name: '   ' } }), /domain\.name/],
      [sample({ domain: { version: '' } }), /domain\.version/],
      [sample({ domain: { chainId: 0 } }), /domain\.chainId must be positive/],
      [sample({ domain: { chainId: -1 } }), /domain\.chainId/],
      [sample({ domain: { verifyingContract: '0x1234' } }), /domain\.verifyingContract/],
      [sample({ authorization: { from: 'not-an-address' } }), /authorization\.from/],
      [sample({ authorization: { to: '0xAbCdEf1234567890aBcDeF1234567890AbCdEf12' } }), /authorization\.to/],
      [sample({ authorization: { value: '01' } }), /authorization\.value/],
      [sample({ authorization: { value: '-1' } }), /authorization\.value/],
      [sample({ authorization: { value: '1.5' } }), /authorization\.value/],
      [sample({ authorization: { value: Number.MAX_SAFE_INTEGER + 1 } }), /authorization\.value/],
      [sample({ authorization: { validAfter: (2n ** 256n).toString() } }), /authorization\.validAfter exceeds uint256/],
      [sample({ authorization: { nonce: '0x1234' } }), /authorization\.nonce/],
      [sample({ signature: '0x1234' }), /signature/],
      [sample({ now: -1 }), /now/],
    ];

    for (const [input, pattern] of cases) {
      expect(() => example.normalizeAuthorization(input)).toThrow(pattern);
    }
  });

  it('prints usage for --help and rejects invalid CLI arguments', () => {
    const help = runCli('--help');
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('Usage: node examples/verify-x402-authorization.cjs');

    const tooMany = runCli('one.json', 'two.json');
    expect(tooMany.status).toBe(2);
    expect(tooMany.stderr).toContain('Usage:');

    const unknownFlag = runCli('--bogus');
    expect(unknownFlag.status).toBe(2);
    expect(unknownFlag.stderr).toContain('Usage:');
  });

  it('runs the built-in sample from the CLI', () => {
    const result = runCli();
    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout);
    expect(parsed.valid).toBe(true);
    expect(parsed.signer).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
  });

  it('reads an authorization file and reports verification failures with exit code 1', () => {
    const validPath = join(tempDir, 'valid.json');
    writeFileSync(validPath, JSON.stringify(sample(), null, 2));
    const valid = runCli(validPath);
    expect(valid.status).toBe(0);
    expect(JSON.parse(valid.stdout).valid).toBe(true);

    const expiredPath = join(tempDir, 'expired.json');
    writeFileSync(expiredPath, JSON.stringify(sample({ now: 4102444800 }), null, 2));
    const expired = runCli(expiredPath);
    expect(expired.status).toBe(1);
    expect(JSON.parse(expired.stdout)).toMatchObject({
      valid: false,
      signatureValid: true,
      withinValidityWindow: false,
    });
  });

  it('reports unreadable, malformed and invalid authorization files with exit code 2', () => {
    const missing = runCli(join(tempDir, 'missing.json'));
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('Unable to read authorization:');

    const malformedPath = join(tempDir, 'malformed.json');
    writeFileSync(malformedPath, '{not json');
    const malformed = runCli(malformedPath);
    expect(malformed.status).toBe(2);
    expect(malformed.stderr).toContain('Unable to read authorization:');

    const invalidPath = join(tempDir, 'invalid.json');
    writeFileSync(invalidPath, JSON.stringify(sample({ signature: '0xdeadbeef' })));
    const invalid = runCli(invalidPath);
    expect(invalid.status).toBe(2);
    expect(invalid.stderr).toContain('Invalid authorization: signature');
  });
});
