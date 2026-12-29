import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import {
  deserializeAgentExecutionProof,
  serializeAgentExecutionProof,
} from '../src/utils/proof-json.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 42n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0xdeadbeef',
};

describe('execution proof JSON codec input isolation', () => {
  it('serializes a frozen proof without mutating it and returns a fresh object', () => {
    const frozen = Object.freeze({ ...proof, timestamp: 1_700_000_000 });
    const before = { ...frozen };

    const serialized = serializeAgentExecutionProof(frozen);

    expect(frozen).toEqual(before);
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(serialized).not.toBe(frozen);
    expect(serialized).toEqual({
      agentId: proof.agentId,
      stateHash: proof.stateHash,
      computationEpoch: '42',
      x402ReceiptHash: proof.x402ReceiptHash,
      zkProof: proof.zkProof,
      timestamp: 1_700_000_000,
    });
  });

  it('deserializes a frozen serialized proof without mutating it and returns a fresh object', () => {
    const serialized = Object.freeze(serializeAgentExecutionProof(proof));
    const before = { ...serialized };

    const restored = deserializeAgentExecutionProof(serialized);

    expect(serialized).toEqual(before);
    expect(Object.isFrozen(serialized)).toBe(true);
    expect(restored).not.toBe(serialized);
    expect(restored).toEqual(proof);

    restored.agentId = ('0x' + '44'.repeat(32)) as Hex;
    expect(serialized.agentId).toBe(proof.agentId);
  });

  it('preserves hex field casing instead of rewriting caller values', () => {
    const mixedCase: AgentExecutionProof = {
      ...proof,
      agentId: ('0x' + 'AA'.repeat(32)) as Hex,
      stateHash: ('0x' + 'Bb'.repeat(32)) as Hex,
      x402ReceiptHash: ('0x' + 'CC'.repeat(32)) as Hex,
      zkProof: '0xAbCd',
    };

    const serialized = serializeAgentExecutionProof(mixedCase);

    expect(serialized.agentId).toBe(mixedCase.agentId);
    expect(serialized.stateHash).toBe(mixedCase.stateHash);
    expect(serialized.x402ReceiptHash).toBe(mixedCase.x402ReceiptHash);
    expect(serialized.zkProof).toBe(mixedCase.zkProof);
    expect(deserializeAgentExecutionProof(serialized)).toEqual(mixedCase);
  });
});
