import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeFunctionData, encodePacked, keccak256 } from 'viem';

const script = fileURLToPath(new URL('../examples/decode-anchor-calldata.cjs', import.meta.url));

const ANCHOR_ABI = [
  {
    type: 'function',
    name: 'anchorAttestation',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'bytes32' },
      { name: 'stateHash', type: 'bytes32' },
      { name: 'computationEpoch', type: 'uint256' },
      { name: 'x402ReceiptHash', type: 'bytes32' },
      { name: 'zkProof', type: 'bytes' },
    ],
    outputs: [{ name: 'attestationHash', type: 'bytes32' }],
  },
] as const;

const agentId = ('0x' + '11'.repeat(32)) as `0x${string}`;
const stateHash = ('0x' + '22'.repeat(32)) as `0x${string}`;
const x402ReceiptHash = ('0x' + '33'.repeat(32)) as `0x${string}`;
const computationEpoch = 9007199254740993n;
const zkProof = '0xdeadbeef' as const;

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-anchor-calldata example CLI', () => {
  it('prints usage for help and rejects missing, extra, or option-like arguments', () => {
    for (const args of [['--help'], ['-h']]) {
      const result = run(args);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^Usage: node examples\/decode-anchor-calldata\.cjs/);
      expect(result.stderr).toBe('');
    }

    for (const args of [[], ['--unknown'], ['0x1234', '0x5678']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/decode-anchor-calldata\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('decodes anchor calldata into proof fields and the packed digest', () => {
    const calldata = encodeFunctionData({
      abi: ANCHOR_ABI,
      functionName: 'anchorAttestation',
      args: [agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof],
    });
    const result = run([calldata]);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      functionName: 'anchorAttestation',
      selector: calldata.slice(0, 10),
      agentId,
      stateHash,
      computationEpoch: '9007199254740993',
      x402ReceiptHash,
      zkProof,
      attestationDigest: keccak256(
        encodePacked(
          ['bytes32', 'bytes32', 'uint256', 'bytes32'],
          [agentId, stateHash, computationEpoch, x402ReceiptHash]
        )
      ),
    });
  });

  it('rejects malformed hex, unknown selectors, and truncated payloads', () => {
    const calldata = encodeFunctionData({
      abi: ANCHOR_ABI,
      functionName: 'anchorAttestation',
      args: [agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof],
    });

    for (const [input, pattern] of [
      ['abcd', /0x-prefixed even-length hex/],
      ['0x123', /0x-prefixed even-length hex/],
      ['0xzz', /0x-prefixed even-length hex/],
      [calldata.replace(/^0x[0-9a-fA-F]{8}/, '0x12345678'), /selector does not match anchorAttestation/],
      [calldata.slice(0, 10), /Invalid anchorAttestation calldata/],
      [calldata.slice(0, 10 + 64), /Invalid anchorAttestation calldata/],
    ] as const) {
      const result = run([input]);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(pattern);
    }
  });
});
