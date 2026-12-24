import { describe, it, expect } from 'vitest';
import type { Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const baseProof = (): AgentExecutionProof => ({
  agentId: ('0x' + '11'.repeat(32)) as Hex,
  stateHash: ('0x' + '22'.repeat(32)) as Hex,
  computationEpoch: 42n,
  x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
  zkProof: '0x1234',
});

describe('attestation digest binds public fields without coupling to proof bytes', () => {
  it('keeps digest and verifier public inputs stable when only zkProof changes', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const first = baseProof();
    const second = { ...first, zkProof: ('0x' + 'ab'.repeat(96)) as Hex };

    expect(relay.computeAttestationDigest(second)).toBe(relay.computeAttestationDigest(first));
    expect(relay.generateVerifierPublicInputs(second)).toEqual(relay.generateVerifierPublicInputs(first));
  });

  it('forwards each proof payload unchanged while sharing identical public inputs', async () => {
    const seen: Array<{ zkProof: Hex; inputs: readonly [Hex, Hex, Hex, Hex] }> = [];
    const makeRelay = () => new KiteZKAttestationRelay(undefined, (proof, inputs) => {
      seen.push({ zkProof: proof.zkProof, inputs });
      return true;
    });
    const first = baseProof();
    const second = { ...baseProof(), zkProof: ('0x' + 'cd'.repeat(64)) as Hex };

    const firstResult = await makeRelay().verifyAttestationProof(first);
    const secondResult = await makeRelay().verifyAttestationProof(second);

    expect(firstResult.valid).toBe(true);
    expect(secondResult.valid).toBe(true);
    expect(firstResult.attestationDigest).toBe(secondResult.attestationDigest);
    expect(seen.map(entry => entry.zkProof)).toEqual([first.zkProof, second.zkProof]);
    expect(seen[0].inputs).toEqual(seen[1].inputs);
  });
});
