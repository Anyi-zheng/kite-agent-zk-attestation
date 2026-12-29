import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => `0x${byte.repeat(32)}`;

function makeProof(): AgentExecutionProof {
  return {
    agentId: digest('11'),
    stateHash: digest('22'),
    computationEpoch: 5n,
    x402ReceiptHash: digest('33'),
    zkProof: '0x1234',
  };
}

describe('KiteZKAttestationRelay verification input snapshot', () => {
  it('keeps the validated snapshot when the caller edits the proof during verification', async () => {
    const original = makeProof();
    const raw = { ...original };
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    let seenProof: AgentExecutionProof | undefined;
    let seenInputs: readonly [Hex, Hex, Hex, Hex] | undefined;
    let seenValidInputs: readonly [Hex, Hex, Hex, Hex] | undefined;

    const relay = new KiteZKAttestationRelay(undefined, async (proof, inputs) => {
      seenProof = { ...proof };
      seenInputs = inputs;
      seenValidInputs = relay.generateVerifierPublicInputs(original);
      await pending;
      return true;
    });

    const verification = relay.verifyAttestationProof(raw);
    raw.agentId = digest('44');
    raw.stateHash = digest('55');
    raw.computationEpoch = 1n;
    raw.x402ReceiptHash = digest('66');
    raw.zkProof = '0xffff';
    release();

    const result = await verification;
    expect(seenProof).toEqual(original);
    expect(seenInputs).toEqual(seenValidInputs);
    expect(result).toMatchObject({
      valid: true,
      agentId: original.agentId,
      epoch: original.computationEpoch,
      attestationDigest: relay.computeAttestationDigest(original),
    });
    expect(relay.lastAcceptedEpoch(original.agentId)).toBe(original.computationEpoch);
    expect(Object.isFrozen(raw)).toBe(false);
  });

  it('reads each proof field once instead of rereading a changing getter', async () => {
    let epochReads = 0;
    const raw = {
      ...makeProof(),
      get computationEpoch() {
        epochReads++;
        return epochReads === 1 ? 5n : 1n;
      },
    } as AgentExecutionProof;
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    const result = await relay.verifyAttestationProof(raw);

    expect(epochReads).toBe(1);
    expect(result.valid).toBe(true);
    expect(result.epoch).toBe(5n);
    expect(relay.lastAcceptedEpoch(raw.agentId)).toBe(5n);
  });
});
