import { describe, expect, it } from 'vitest';
import { encodePacked, keccak256, type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

const proof: AgentExecutionProof = {
  agentId: digest('11'),
  stateHash: digest('22'),
  computationEpoch: 42n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};

// keccak256(abi.encodePacked(agentId, stateHash, computationEpoch, x402ReceiptHash))
const EXPECTED_DIGEST = '0xffdb07e2297a0fcce686f72f225c5cefe389f9fab25fe9db9b55d978322f0cad' as Hex;

describe('attestation digest vector', () => {
  it('matches the packed keccak256 fixture and an independent viem encoding', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const computed = relay.computeAttestationDigest(proof);

    expect(computed).toBe(EXPECTED_DIGEST);
    expect(computed).toBe(
      keccak256(
        encodePacked(
          ['bytes32', 'bytes32', 'uint256', 'bytes32'],
          [proof.agentId, proof.stateHash, proof.computationEpoch, proof.x402ReceiptHash]
        )
      )
    );
  });

  it('binds every packed field and returns the same digest after verification', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const accepted = await relay.verifyAttestationProof(proof);

    expect(accepted.valid).toBe(true);
    expect(accepted.attestationDigest).toBe(EXPECTED_DIGEST);

    const variants: AgentExecutionProof[] = [
      { ...proof, agentId: digest('44') },
      { ...proof, stateHash: digest('55') },
      { ...proof, computationEpoch: 43n },
      { ...proof, x402ReceiptHash: digest('66') },
    ];
    for (const variant of variants) {
      expect(relay.computeAttestationDigest(variant)).not.toBe(EXPECTED_DIGEST);
    }
  });
});
