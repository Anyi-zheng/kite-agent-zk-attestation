import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/encode-deployment-args.cjs', import.meta.url));
const usage = 'Usage: node examples/encode-deployment-args.cjs <verifier-address>';
const verifierAddress = '0x89c57532A1553FBe98a008fe3960098f9E7C0572';

function run(...args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('deployment constructor argument CLI', () => {
  it.each([['--help'], ['-h']])('prints usage for %s without writing an error', (flag) => {
    const result = run(flag);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`${usage}\n`);
    expect(result.stderr).toBe('');
  });

  it('encodes a checksummed verifier address as one left-padded ABI word', () => {
    const result = run(verifierAddress);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(`0x${verifierAddress.slice(2).toLowerCase().padStart(64, '0')}\n`);
  });

  it('accepts an all-lowercase address and encodes the same word', () => {
    const lower = verifierAddress.toLowerCase();
    const result = run(lower);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`0x${lower.slice(2).padStart(64, '0')}\n`);
  });

  it.each([
    { args: [] },
    { args: ['--output'] },
    { args: [verifierAddress, 'extra'] },
    { args: [''] },
  ])('rejects malformed invocation $args with status 2 and usage', ({ args }) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(`${usage}\n`);
  });

  it.each([
    'not-an-address',
    '0x1234',
    '0x89C57532a1553fbe98a008fe3960098f9e7c0572',
    '0x89c57532A1553FBe98a008fe3960098f9E7C0573',
  ])('rejects invalid verifier address %s', (address) => {
    const result = run(address);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Invalid verifier address');
  });

  it('rejects the zero verifier address accepted by the registry constructor guard', () => {
    const result = run('0x0000000000000000000000000000000000000000');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('rejects the zero address');
  });
});
