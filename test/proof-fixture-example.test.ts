import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AgentExecutionProofSchema } from '../src/index.js';

const script = fileURLToPath(new URL('../examples/generate-proof-fixture.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function parseFixture(stdout: string) {
  const fixture = JSON.parse(stdout);
  return AgentExecutionProofSchema.parse({
    ...fixture,
    computationEpoch: BigInt(fixture.computationEpoch),
  });
}

describe('proof fixture generator CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects malformed options without a fixture', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/generate-proof-fixture\.cjs/);
    expect(help.stderr).toBe('');

    for (const args of [
      ['--help', '--epoch', '1'],
      ['--unknown'],
      ['--epoch'],
      ['--epoch', '1', '--epoch', '2'],
      ['value'],
    ]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('Usage: node examples/generate-proof-fixture.cjs');
    }
  });

  it('prints a deterministic fixture that passes the proof schema', () => {
    const first = run([]);
    const second = run([]);
    expect(first.status).toBe(0);
    expect(first.stderr).toBe('');
    expect(first.stdout).toBe(second.stdout);

    const parsed = parseFixture(first.stdout);
    expect(parsed).toEqual({
      agentId: `0x${'11'.repeat(32)}`,
      stateHash: `0x${'22'.repeat(32)}`,
      computationEpoch: 42n,
      x402ReceiptHash: `0x${'33'.repeat(32)}`,
      zkProof: '0x1234567890abcdef',
    });
    expect(first.stdout).not.toContain('timestamp');
  });

  it('serializes customized proof fields and optional timestamp metadata', () => {
    const maxEpoch = (2n ** 256n - 1n).toString();
    const result = run([
      '--agent-id', `0x${'AA'.repeat(32)}`,
      '--state-hash', `0x${'bb'.repeat(32)}`,
      '--epoch', maxEpoch,
      '--x402-receipt-hash', `0x${'cd'.repeat(32)}`,
      '--zk-proof', '0xdeadBEEF',
      '--timestamp', '1700000000',
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const fixture = JSON.parse(result.stdout);
    expect(fixture.computationEpoch).toBe(maxEpoch);
    expect(typeof fixture.computationEpoch).toBe('string');
    expect(parseFixture(result.stdout)).toEqual({
      agentId: `0x${'AA'.repeat(32)}`,
      stateHash: `0x${'bb'.repeat(32)}`,
      computationEpoch: 2n ** 256n - 1n,
      x402ReceiptHash: `0x${'cd'.repeat(32)}`,
      zkProof: '0xdeadBEEF',
      timestamp: 1700000000,
    });
  });

  it.each([
    ['zero epoch', ['--epoch', '0']],
    ['leading-zero epoch', ['--epoch', '042']],
    ['negative epoch', ['--epoch', '-1']],
    ['oversized epoch', ['--epoch', (2n ** 256n).toString()]],
    ['malformed agent id', ['--agent-id', '0x1234']],
    ['odd-byte zkProof', ['--zk-proof', '0xabc']],
    ['zero timestamp', ['--timestamp', '0']],
    ['unsafe timestamp', ['--timestamp', '9007199254740992']],
  ])('rejects an invalid fixture for %s', (_label, args) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^Invalid /);
  });
});
