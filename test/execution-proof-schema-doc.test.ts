import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AgentExecutionProofSchema } from '../src/types.js';
import {
  deserializeAgentExecutionProof,
  serializeAgentExecutionProof,
} from '../src/utils/proof-json.js';

const documentation = readFileSync(
  new URL('../docs/execution-proof-schema.md', import.meta.url),
  'utf8'
);

const jsonExample = documentation.match(/```json\n([\s\S]*?)\n```/)?.[1];

describe('execution proof schema documentation', () => {
  it('lists every schema field', () => {
    for (const field of [
      'agentId',
      'stateHash',
      'computationEpoch',
      'x402ReceiptHash',
      'zkProof',
      'timestamp',
    ]) {
      expect(documentation).toContain(`\`${field}\``);
    }
  });

  it('keeps its JSON example round-trippable through the proof codec', () => {
    expect(jsonExample).toBeTypeOf('string');
    const serialized = JSON.parse(jsonExample!);
    const proof = deserializeAgentExecutionProof(serialized);

    expect(proof.computationEpoch).toBe(42n);
    expect(proof.timestamp).toBe(1700000000000);
    expect(serializeAgentExecutionProof(proof)).toEqual(serialized);
  });

  it('agrees with the documented epoch bounds', () => {
    const base = deserializeAgentExecutionProof(JSON.parse(jsonExample!));
    for (const computationEpoch of [1n, 2n ** 256n - 1n]) {
      expect(AgentExecutionProofSchema.safeParse({ ...base, computationEpoch }).success).toBe(true);
    }
    for (const computationEpoch of [0n, 2n ** 256n]) {
      expect(AgentExecutionProofSchema.safeParse({ ...base, computationEpoch }).success).toBe(false);
    }
  });
});
