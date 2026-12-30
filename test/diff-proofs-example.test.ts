import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/index.js';

const require = createRequire(import.meta.url);
const { diffProofs, parseProofDocument } = require('../examples/diff-proofs.cjs');
const script = fileURLToPath(new URL('../examples/diff-proofs.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const digest = (byte: string) => `0x${byte.repeat(32)}` as const;
const baseProof = {
  agentId: digest('11'),
  stateHash: digest('22'),
  computationEpoch: '7',
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
  timestamp: 1700000000,
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('execution proof diff example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('normalizes epoch values and rejects malformed proof documents', () => {
    const parsed = parseProofDocument(baseProof, 'before');
    expect(parsed.computationEpoch).toBe(7n);
    expect(parseProofDocument({ ...baseProof, computationEpoch: 7 }, 'before').computationEpoch).toBe(7n);

    for (const badEpoch of ['0', '07', '-1', '1.5', 0, 1.5, Number.MAX_SAFE_INTEGER + 1, true, null]) {
      expect(() => parseProofDocument({ ...baseProof, computationEpoch: badEpoch }, 'before'))
        .toThrow(/before\.computationEpoch must be a canonical positive decimal string or positive safe integer/);
    }
    expect(() => parseProofDocument([], 'before')).toThrow(/before must be a JSON object/);
    expect(() => parseProofDocument({ ...baseProof, agentId: '0x1234' }, 'before'))
      .toThrow(/Invalid before: .*agentId/);
  });

  it('reports identical proofs and timestamp-only metadata differences', () => {
    const same = diffProofs(baseProof, { ...baseProof });
    expect(same).toMatchObject({
      identical: true,
      changedFields: [],
      timestampOnlyChange: false,
      digestChanged: false,
    });
    expect(same.digestBefore).toBe(same.digestAfter);

    const timestampOnly = diffProofs(baseProof, { ...baseProof, timestamp: 1700000001 });
    expect(timestampOnly).toMatchObject({
      identical: false,
      changedFields: ['timestamp'],
      timestampOnlyChange: true,
      digestChanged: false,
    });
    expect(timestampOnly.digestBefore).toBe(timestampOnly.digestAfter);

    const upperAgentId = `0x${'11'.repeat(32).toUpperCase()}` as const;
    const caseOnly = diffProofs(baseProof, { ...baseProof, agentId: upperAgentId });
    expect(caseOnly).toMatchObject({
      identical: true,
      changedFields: [],
      digestChanged: false,
    });
  });

  it('reports digest-changing fields against the relay digest', () => {
    const after = { ...baseProof, stateHash: digest('44'), computationEpoch: '8' };
    const result = diffProofs(baseProof, after);
    expect(result).toMatchObject({
      identical: false,
      changedFields: ['stateHash', 'computationEpoch'],
      timestampOnlyChange: false,
      digestChanged: true,
    });
    const relay = new KiteZKAttestationRelay();
    expect(result.digestBefore).toBe(relay.computeAttestationDigest({
      ...baseProof,
      computationEpoch: 7n,
    }));
    expect(result.digestAfter).toBe(relay.computeAttestationDigest({
      ...after,
      computationEpoch: 8n,
    }));

    const proofBytesOnly = diffProofs(baseProof, { ...baseProof, zkProof: '0xabcd' });
    expect(proofBytesOnly).toMatchObject({
      changedFields: ['zkProof'],
      digestChanged: false,
    });
  });

  it('prints usage for help and rejects malformed arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/diff-proofs\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [['--unknown'], ['only-one.json'], ['a.json', 'b.json', 'c.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/diff-proofs\.cjs/);
      expect(bad.stdout).toBe('');
    }
  });

  it('diffs JSON files and reports unreadable or invalid inputs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-proof-diff-'));
    try {
      const beforePath = join(dir, 'before.json');
      const afterPath = join(dir, 'after.json');
      writeFileSync(beforePath, JSON.stringify(baseProof));
      writeFileSync(afterPath, JSON.stringify({ ...baseProof, stateHash: digest('44'), timestamp: 1700000001 }));

      const ok = run([beforePath, afterPath]);
      expect(ok.status).toBe(0);
      expect(ok.stderr).toBe('');
      expect(JSON.parse(ok.stdout)).toMatchObject({
        identical: false,
        changedFields: ['stateHash', 'timestamp'],
        timestampOnlyChange: false,
        digestChanged: true,
      });

      const missing = run([join(dir, 'missing.json'), afterPath]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toContain('Unable to read before file');

      const malformedPath = join(dir, 'malformed.json');
      writeFileSync(malformedPath, '{not json');
      const malformed = run([beforePath, malformedPath]);
      expect(malformed.status).toBe(2);
      expect(malformed.stderr).toContain('Invalid JSON in after file');

      const invalidPath = join(dir, 'invalid.json');
      writeFileSync(invalidPath, JSON.stringify({ ...baseProof, stateHash: '0x1234' }));
      const invalid = run([beforePath, invalidPath]);
      expect(invalid.status).toBe(2);
      expect(invalid.stderr).toContain('Invalid after:');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
