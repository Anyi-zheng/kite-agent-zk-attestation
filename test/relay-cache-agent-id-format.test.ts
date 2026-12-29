import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const agentId = ('0x' + 'AB'.repeat(32)) as Hex;
const otherAgent = ('0x' + '22'.repeat(32)) as Hex;

function proofAt(id: Hex, computationEpoch: bigint): AgentExecutionProof {
  return {
    agentId: id,
    stateHash: ('0x' + '11'.repeat(32)) as Hex,
    computationEpoch,
    x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
    zkProof: '0x1234',
  };
}

describe('relay epoch cache agent ID format validation', () => {
  const relay = new KiteZKAttestationRelay();

  it.each([
    ['empty string', ''],
    ['missing 0x prefix', 'ab'.repeat(32)],
    ['31-byte value', '0x' + 'AB'.repeat(31)],
    ['33-byte value', '0x' + 'AB'.repeat(33)],
    ['odd-length hex', '0x' + 'A'.repeat(63)],
    ['non-hex characters', '0x' + 'zz'.repeat(32)],
    ['uppercase 0X prefix', '0X' + 'AB'.repeat(32)],
    ['trailing newline', agentId + '\n'],
    ['surrounding spaces', ' ' + agentId + ' '],
  ])('rejects malformed ID string (%s) without trimming or coercing it', (_label, bad) => {
    expect(() => relay.lastAcceptedEpoch(bad as never)).toThrow('32-byte hex string');
    expect(() => relay.forgetAgent(bad as never)).toThrow('32-byte hex string');
  });

  it('leaves accepted entries and pending verifications untouched when deletion input is invalid', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const checked = new KiteZKAttestationRelay(undefined, async (proof) => {
      if (proof.computationEpoch === 2n) await gate;
      return true;
    });

    expect((await checked.verifyAttestationProof(proofAt(agentId, 1n))).valid).toBe(true);
    const pending = checked.verifyAttestationProof(proofAt(otherAgent, 2n));
    expect(() => checked.forgetAgent(('0x' + 'AB'.repeat(31)) as Hex)).toThrow('32-byte hex string');
    expect(checked.lastAcceptedEpoch(agentId)).toBe(1n);
    release();

    expect((await pending).valid).toBe(true);
    expect(checked.lastAcceptedEpoch(otherAgent)).toBe(2n);
    expect(checked.forgetAgent(agentId)).toBe(true);
  });
});
