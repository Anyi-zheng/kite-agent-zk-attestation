import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';

const agentId = ('0x' + 'AB'.repeat(32)) as Hex;

describe('relay epoch cache agent ID validation', () => {
  const relay = new KiteZKAttestationRelay();

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['number', 123],
    ['object', {}],
    ['array containing a valid ID', [agentId]],
    ['object coercing to a valid ID', { toString: () => agentId }],
    ['boxed string', new String(agentId)],
  ])('rejects %s instead of coercing it', (_label, bad) => {
    expect(() => relay.lastAcceptedEpoch(bad as never)).toThrow('32-byte hex string');
    expect(() => relay.forgetAgent(bad as never)).toThrow('32-byte hex string');
  });

  it('accepts mixed-case hex IDs for reads and deletion', async () => {
    const checked = new KiteZKAttestationRelay(undefined, () => true);
    const accepted = await checked.verifyAttestationProof({
      agentId,
      stateHash: ('0x' + '22'.repeat(32)) as Hex,
      computationEpoch: 1n,
      x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
      zkProof: '0x1234',
    });
    expect(accepted.valid).toBe(true);
    expect(checked.lastAcceptedEpoch(agentId.toLowerCase() as Hex)).toBe(1n);
    expect(checked.forgetAgent(agentId)).toBe(true);
    expect(checked.lastAcceptedEpoch(agentId)).toBeNull();
  });
});
