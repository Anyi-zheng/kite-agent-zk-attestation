import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

const proof: AgentExecutionProof = {
  agentId: digest('aa'),
  stateHash: digest('11'),
  computationEpoch: 7n,
  x402ReceiptHash: digest('22'),
  zkProof: '0x1234',
  timestamp: 1_700_000_000_000,
};

describe('relay verifier frozen inputs', () => {
  it('passes a frozen parsed copy and frozen public inputs instead of caller objects', async () => {
    let candidateRef: unknown;
    let publicInputsRef: unknown;
    let proofWasFrozen = false;
    let inputsWereFrozen = false;
    const relay = new KiteZKAttestationRelay(undefined, (candidate, publicInputs) => {
      candidateRef = candidate;
      publicInputsRef = publicInputs;
      proofWasFrozen = Object.isFrozen(candidate);
      inputsWereFrozen = Object.isFrozen(publicInputs);
      return true;
    });
    const expectedInputs = relay.generateVerifierPublicInputs(proof);
    const callerProof = Object.assign({}, proof, { extraField: 'caller-only' });

    const result = await relay.verifyAttestationProof(callerProof);

    expect(result.valid).toBe(true);
    expect(proofWasFrozen).toBe(true);
    expect(inputsWereFrozen).toBe(true);
    expect(candidateRef).not.toBe(callerProof as unknown);
    expect(candidateRef).toEqual(proof);
    expect(publicInputsRef).toEqual(expectedInputs);
    expect(Object.keys(candidateRef as object)).toEqual([
      'agentId',
      'stateHash',
      'computationEpoch',
      'x402ReceiptHash',
      'zkProof',
      'timestamp',
    ]);
    expect(() => {
      (candidateRef as { stateHash: Hex }).stateHash = digest('ff');
    }).toThrow(TypeError);
    expect(() => {
      (publicInputsRef as Hex[])[0] = digest('ff');
    }).toThrow(TypeError);
    expect(callerProof.extraField).toBe('caller-only');
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(7n);
  });
});
