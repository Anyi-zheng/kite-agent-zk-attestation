import { describe, expect, it } from 'vitest';
import {
  deserializeAgentExecutionProof,
  serializeAgentExecutionProof,
} from '../src/utils/proof-json.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 1n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('execution proof JSON codec boundaries', () => {
  it('restores the minimum epoch and the maximum safe timestamp', () => {
    const serialized = serializeAgentExecutionProof({
      ...proof,
      computationEpoch: 1n,
      timestamp: Number.MAX_SAFE_INTEGER,
    });
    expect(deserializeAgentExecutionProof(serialized)).toEqual({
      ...proof,
      computationEpoch: 1n,
      timestamp: Number.MAX_SAFE_INTEGER,
    });
  });

  it('drops unrecognized serialized fields during deserialization', () => {
    const serialized = {
      ...serializeAgentExecutionProof(proof),
      extra: 'ignored',
    };
    expect(deserializeAgentExecutionProof(serialized)).toEqual(proof);
  });

  it('rejects zero sentinels and malformed hashes on deserialization', () => {
    const serialized = serializeAgentExecutionProof(proof);
    const zero = '0x' + '00'.repeat(32);
    expect(() => deserializeAgentExecutionProof({ ...serialized, agentId: zero })).toThrow();
    expect(() => deserializeAgentExecutionProof({ ...serialized, stateHash: zero })).toThrow();
    expect(() => deserializeAgentExecutionProof({ ...serialized, x402ReceiptHash: '0x1234' })).toThrow();
    expect(() => deserializeAgentExecutionProof({ ...serialized, zkProof: '0xabc' })).toThrow();
  });

  it('rejects out-of-range timestamps on deserialization', () => {
    const serialized = serializeAgentExecutionProof(proof);
    for (const timestamp of [0, -1, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => deserializeAgentExecutionProof({ ...serialized, timestamp })).toThrow();
    }
  });
});
