import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { AgentExecutionProofSchema, type AgentExecutionProof } from '../src/types.js';

const baseProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 42n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0x1234',
};

describe('proof schema projection', () => {
  it('drops unrecognized fields while keeping every known proof field', () => {
    const raw = { ...baseProof, unexpected: 'ignored', metadata: { nested: true } };
    const parsed = AgentExecutionProofSchema.parse(raw);

    expect(parsed).toEqual(baseProof);
    expect(Object.keys(parsed).sort()).toEqual([
      'agentId',
      'computationEpoch',
      'stateHash',
      'x402ReceiptHash',
      'zkProof',
    ]);
    expect('unexpected' in parsed).toBe(false);
    expect('metadata' in parsed).toBe(false);
  });

  it('does not let extra properties change the digest or reach the verifier', async () => {
    const canonical = new KiteZKAttestationRelay();
    const seen: Array<{ proof: AgentExecutionProof; inputs: readonly string[] }> = [];
    const relay = new KiteZKAttestationRelay(undefined, (proof, inputs) => {
      seen.push({ proof, inputs });
      return true;
    });
    const raw = { ...baseProof, unexpected: 'ignored', proofSystem: 'not-part-of-proof' };

    expect(relay.computeAttestationDigest(raw)).toBe(canonical.computeAttestationDigest(baseProof));

    const result = await relay.verifyAttestationProof(raw);
    expect(result.valid).toBe(true);
    expect(result.attestationDigest).toBe(canonical.computeAttestationDigest(baseProof));
    expect(seen).toHaveLength(1);
    expect(seen[0].proof).toEqual(baseProof);
    expect('unexpected' in seen[0].proof).toBe(false);
    expect(seen[0].inputs).toEqual(relay.generateVerifierPublicInputs(baseProof));
  });

  it('rejects malformed proof fields instead of silently projecting them', () => {
    const malformed = {
      ...baseProof,
      agentId: '0x' + '11'.repeat(31),
      stateHash: 'not-hex',
    };

    expect(() => AgentExecutionProofSchema.parse(malformed)).toThrow();
    expect(() => AgentExecutionProofSchema.parse({ ...baseProof, computationEpoch: -1n })).toThrow();
    expect(() => AgentExecutionProofSchema.parse({ ...baseProof, zkProof: undefined })).toThrow();
  });
});
