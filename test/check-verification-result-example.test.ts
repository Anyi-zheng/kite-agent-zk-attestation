import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/check-verification-result.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const hex32 = (byte: string) => `0x${byte.repeat(32)}`;
const zeroHash = hex32('00');

function result(overrides: Record<string, unknown> = {}) {
  return {
    valid: false,
    attestationDigest: hex32('aa'),
    epoch: '1',
    agentId: hex32('bb'),
    rejectionReason: 'Epoch rollback or replay detected: current epoch 1 <= registered 1',
    ...overrides,
  };
}

function schemaRejection(overrides: Record<string, unknown> = {}) {
  return {
    valid: false,
    attestationDigest: zeroHash,
    epoch: '0',
    agentId: zeroHash,
    rejectionReason: 'Schema validation failed: agentId: Invalid',
    ...overrides,
  };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withJsonFile(value: unknown, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-check-verification-result-'));
  try {
    const file = join(dir, 'result.json');
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('verification result checker CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown or extra arguments without reading files', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/check-verification-result\.cjs/);
    expect(help.stderr).toBe('');

    const unknown = run(['--unknown']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/^Usage: node examples\/check-verification-result\.cjs/);

    const extra = run(['one.json', 'two.json']);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toMatch(/^Usage: node examples\/check-verification-result\.cjs/);

    const empty = run(['']);
    expect(empty.status).toBe(2);
    expect(empty.stderr).toMatch(/^Usage: node examples\/check-verification-result\.cjs/);
  });

  it('validates accepted, replay-rejected, and schema-rejected sample results', () => {
    const out = run([]);
    expect(out.status).toBe(0);
    expect(out.stderr).toBe('');
    const parsed = JSON.parse(out.stdout);
    expect(parsed.checked).toBe(3);
    expect(parsed.results.map((r: { valid: boolean }) => r.valid)).toEqual([true, false, false]);
    expect(parsed.results[0]).toMatchObject({ consistent: true, schemaRejection: false, sentinelIdentity: false, epoch: '1' });
    expect(parsed.results[1]).toMatchObject({ consistent: true, schemaRejection: false, sentinelIdentity: false, epoch: '1' });
    expect(parsed.results[2]).toMatchObject({ consistent: true, schemaRejection: true, sentinelIdentity: true, epoch: '0' });
  });

  it('accepts a single result or an array with large decimal epochs and mixed-case sentinels', () => {
    const accepted = {
      valid: true,
      attestationDigest: `0x${'AA'.repeat(32)}`,
      epoch: '9007199254740993',
      agentId: `0x${'BB'.repeat(32)}`,
    };
    const upperZero = `0x${'0'.repeat(64)}`;
    withJsonFile([accepted, schemaRejection({ attestationDigest: upperZero, agentId: upperZero })], (file) => {
      const out = run([file]);
      expect(out.status).toBe(0);
      expect(out.stderr).toBe('');
      const parsed = JSON.parse(out.stdout);
      expect(parsed.checked).toBe(2);
      expect(parsed.results[0]).toMatchObject({ consistent: true, valid: true, epoch: '9007199254740993' });
      expect(parsed.results[1]).toMatchObject({ consistent: true, valid: false, schemaRejection: true, epoch: '0' });
    });

    withJsonFile(accepted, (file) => {
      const out = run([file]);
      expect(out.status).toBe(0);
      expect(JSON.parse(out.stdout).checked).toBe(1);
    });
  });

  it.each([
    ['a schema rejection with a nonzero agentId', schemaRejection({ agentId: hex32('bb') }), 'zero agentId sentinel'],
    ['a schema rejection with a nonzero digest', schemaRejection({ attestationDigest: hex32('aa') }), 'zero attestationDigest sentinel'],
    ['a schema rejection with a positive epoch', schemaRejection({ epoch: '1' }), 'epoch 0'],
    ['an accepted result with a rejection reason', result({ valid: true }), 'must not include a rejectionReason'],
    ['a rejected result without a reason', result({ rejectionReason: undefined }), 'must include a rejectionReason'],
    ['a non-schema rejection with zero identity', result({ agentId: zeroHash }), 'zero agentId sentinel'],
    ['a non-schema rejection with epoch zero', result({ epoch: '0' }), 'positive epoch'],
    ['an unreadable rejected reason', result({ rejectionReason: '   ' }), 'non-empty string'],
    ['a non-boolean valid flag', result({ valid: 'false' }), 'valid must be a boolean'],
    ['a malformed digest', result({ attestationDigest: '0x1234' }), 'attestationDigest must be a 32-byte hex string'],
    ['a non-canonical epoch', result({ epoch: '01' }), 'canonical non-negative decimal string'],
    ['an epoch beyond uint256', result({ epoch: (2n ** 256n).toString() }), 'exceeds the uint256 range'],
    ['a non-object entry', 42, 'verification result must be a plain object'],
  ])('rejects %s with exit 1', (_label, value, message) => {
    withJsonFile(value, (file) => {
      const out = run([file]);
      expect(out.status).toBe(1);
      expect(out.stdout).toBe('');
      expect(out.stderr).toContain(message);
    });
  });

  it('exits 2 for missing files and invalid JSON', () => {
    const missing = run([join(tmpdir(), 'kite-missing-verification-result.json')]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toMatch(/^Unable to read verification result:/);

    withJsonFile('{not json', (file) => {
      const out = run([file]);
      expect(out.status).toBe(2);
      expect(out.stderr).toMatch(/^Unable to read verification result:/);
    });
  });
});
