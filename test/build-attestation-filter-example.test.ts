import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { keccak256, pad, stringToHex } from 'viem';

const script = fileURLToPath(new URL('../examples/build-attestation-filter.cjs', import.meta.url));
const topic0 = keccak256(stringToHex('AttestationAnchored(bytes32,bytes32,bytes32,uint256,address,bytes32)'));
const digest = `0x${'AB'.repeat(32)}`;
const agentId = `0x${'CD'.repeat(32)}`;
const attestor = '0x1234567890abcdef1234567890abcdef12345678';
const contractAddress = '0x89c57532a1553fbe98a008fe3960098f9e7c0572';

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function filterFrom(args: string[]) {
  const result = run(args);
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  return JSON.parse(result.stdout) as { address?: string; topics: Array<string | null> };
}

describe('build-attestation-filter example CLI', () => {
  it('prints usage for help and rejects malformed invocations with exit code 2', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toMatch(/^Usage: node examples\/build-attestation-filter\.cjs/);

    for (const args of [
      ['--unknown'],
      ['--agent-id'],
      ['--agent-id', '--attestor', attestor],
      ['--agent-id', 'not-a-bytes32'],
      ['--attestation-hash', `0x${'11'.repeat(31)}`],
      ['--attestor', '0x1234'],
      ['--address', 'not-an-address'],
      ['--agent-id', agentId, '--agent-id', agentId],
    ]) {
      const result = run(args);
      expect(result.status, args.join(' ')).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('Attestation filter error:');
      expect(result.stderr).toContain('Usage: node examples/build-attestation-filter.cjs');
    }
  });

  it('builds a signature-only filter without optional criteria', () => {
    expect(filterFrom([])).toEqual({ topics: [topic0] });
  });

  it('encodes indexed filters in event topic order and normalizes hex casing', () => {
    const full = filterFrom([
      '--address', contractAddress.toUpperCase().replace('0X', '0x'),
      '--attestation-hash', digest,
      '--agent-id', agentId,
      '--attestor', attestor.toUpperCase().replace('0X', '0x'),
    ]);
    expect(full).toEqual({
      address: contractAddress,
      topics: [
        topic0,
        digest.toLowerCase(),
        agentId.toLowerCase(),
        pad(attestor, { size: 32 }).toLowerCase(),
      ],
    });
  });

  it('pads skipped indexed positions with null so later filters stay aligned', () => {
    expect(filterFrom(['--agent-id', agentId])).toEqual({
      topics: [topic0, null, agentId.toLowerCase()],
    });
    expect(filterFrom(['--attestor', attestor])).toEqual({
      topics: [topic0, null, null, pad(attestor, { size: 32 }).toLowerCase()],
    });
    expect(filterFrom(['--attestation-hash', digest])).toEqual({
      topics: [topic0, digest.toLowerCase()],
    });
  });
});
