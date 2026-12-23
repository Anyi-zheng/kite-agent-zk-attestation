import { describe, it, expect } from 'vitest';
import {
  deserializeAgentExecutionProof,
  serializeAgentExecutionProof,
} from '../src/utils/proof-json.js';
import type { AgentExecutionProof } from '../src/types.js';

const proof: AgentExecutionProof = {
  agentId: '0x1111111111111111111111111111111111111111111111111111111111111111',
  stateHash: '0x2222222222222222222222222222222222222222222222222222222222222222',
  computationEpoch: 2n ** 256n - 1n,
  x402ReceiptHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
  zkProof: '0xdeadbeef',
};

describe('execution proof JSON codec', () => {
  it('round-trips a proof through JSON without losing uint256 precision', () => {
    const serialized = serializeAgentExecutionProof(proof);
    expect(serialized.computationEpoch).toBe((2n ** 256n - 1n).toString());

    const parsed = JSON.parse(JSON.stringify(serialized));
    expect(deserializeAgentExecutionProof(parsed)).toEqual(proof);
  });

  it('preserves the optional timestamp and omits it when absent', () => {
    const withTimestamp = { ...proof, computationEpoch: 42n, timestamp: 1700000000 };
    const serialized = serializeAgentExecutionProof(withTimestamp);
    expect(serialized.timestamp).toBe(1700000000);
    expect(deserializeAgentExecutionProof(serialized)).toEqual(withTimestamp);

    const withoutTimestamp = serializeAgentExecutionProof({ ...proof, computationEpoch: 42n });
    expect('timestamp' in withoutTimestamp).toBe(false);
    expect(deserializeAgentExecutionProof(withoutTimestamp)).toEqual({
      ...proof,
      computationEpoch: 42n,
    });
  });

  it('strips unrecognized fields and rejects malformed proofs during serialization', () => {
    const serialized = serializeAgentExecutionProof({ ...proof, extra: 'ignored' });
    expect('extra' in serialized).toBe(false);
    expect(() => serializeAgentExecutionProof({ ...proof, zkProof: '0xabc' })).toThrow();
    expect(() => serializeAgentExecutionProof({ ...proof, computationEpoch: 0n })).toThrow();
  });

  it.each([
    ['number', 100],
    ['bigint', 100n],
    ['negative', '-1'],
    ['zero', '0'],
    ['leading zero', '0100'],
    ['whitespace', ' 100'],
    ['plus sign', '+100'],
    ['non-digit', '1e3'],
    ['empty', ''],
    ['above uint256', (2n ** 256n).toString()],
  ])('rejects a %s computationEpoch on deserialization', (_label, computationEpoch) => {
    const serialized = serializeAgentExecutionProof(proof);
    expect(() => deserializeAgentExecutionProof({ ...serialized, computationEpoch })).toThrow();
  });

  it.each([null, undefined, 'string', 42, []])('rejects non-object input %j', (value) => {
    expect(() => deserializeAgentExecutionProof(value)).toThrow(TypeError);
  });

  it('rejects missing or malformed fields on deserialization', () => {
    const serialized = serializeAgentExecutionProof(proof);
    expect(() => deserializeAgentExecutionProof({ ...serialized, agentId: 'not-hex' })).toThrow();
    expect(() => deserializeAgentExecutionProof({ ...serialized, timestamp: 1.5 })).toThrow();
    const { stateHash: _removed, ...missingStateHash } = serialized;
    expect(() => deserializeAgentExecutionProof(missingStateHash)).toThrow();
  });

  it('reports unreadable proof fields with the domain error instead of accessor errors', () => {
    const expected = 'Invalid attestation proof: proof fields could not be read';
    const throwingProof = { ...proof };
    Object.defineProperty(throwingProof, 'zkProof', {
      enumerable: true,
      get() {
        throw new Error('unreadable payload');
      },
    });
    const { proxy, revoke } = Proxy.revocable({ ...proof }, {});
    revoke();

    for (const candidate of [throwingProof, proxy]) {
      expect(() => serializeAgentExecutionProof(candidate)).toThrow(expected);
    }

    const serialized = serializeAgentExecutionProof(proof);
    const throwingSerialized: Record<string, unknown> = { ...serialized };
    Object.defineProperty(throwingSerialized, 'agentId', {
      enumerable: true,
      get() {
        throw new Error('unreadable agentId');
      },
    });
    for (const candidate of [throwingSerialized, proxy]) {
      expect(() => deserializeAgentExecutionProof(candidate)).toThrow(expected);
    }
  });

});
