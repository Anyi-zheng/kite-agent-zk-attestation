import { describe, expect, it } from 'vitest';
import { zeroHash, type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const action = (byte: string): Hex => (`0x${byte.repeat(32)}`) as Hex;

describe('local attestation lifecycle rejection handling', () => {
  it('keeps verifier rejections out of the relay cache and pruner until the same epoch is accepted', async () => {
    const actions = [action('11'), action('22')];
    const tree = new AgentStateTree(actions);
    const stateRoot = tree.getRoot();
    expect(verifyInclusionPath(actions[0], tree.getInclusionPath(0), stateRoot)).toBe(true);

    const agentId = action('aa');
    const proof: AgentExecutionProof = {
      agentId,
      stateHash: stateRoot,
      computationEpoch: 1n,
      x402ReceiptHash: action('bb'),
      zkProof: '0x1234',
    };
    let accept = false;
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => accept);
    const pipeline = new BatchAttestationPipeline(relay);

    const rejected = await pipeline.processBatch({ proofs: [proof] });
    expect(rejected).toMatchObject({
      totalProcessed: 1,
      acceptedCount: 0,
      rejectedCount: 1,
      anchoredDigests: [],
      perAgentLastAcceptedEpoch: {},
    });
    expect(rejected.rejections).toEqual([
      { agentId, epoch: 1n, reason: 'Proof verification failed' },
    ]);
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(agentId)).toBeNull();

    // Callers feed accepted digests only; a rejected result contributes no archive entry.
    const pruner = new AttestationPrunerDaemon(60_000);
    for (const digest of rejected.anchoredDigests) {
      pruner.recordAttestation({
        agentId,
        epoch: 1n,
        anchoredTimestamp: Date.now(),
        attestationDigest: digest,
      });
    }
    expect(pruner.getRecordCount()).toBe(0);
    expect(pruner.previewPrune()).toEqual({
      scannedCount: 0,
      prunedCount: 0,
      retainedCount: 0,
      prunedEpochs: [],
    });

    // A failed verification does not consume the epoch, so the same proof can be retried.
    accept = true;
    const accepted = await pipeline.processBatch({ proofs: [proof] });
    expect(accepted).toMatchObject({
      totalProcessed: 1,
      acceptedCount: 1,
      rejectedCount: 0,
      rejections: [],
    });
    const digest = accepted.anchoredDigests[0];
    expect(digest).toBe(relay.computeAttestationDigest(proof));
    expect(relay.lastAcceptedEpoch(agentId)).toBe(1n);
    expect(accepted.perAgentLastAcceptedEpoch).toEqual({ [agentId.toLowerCase()]: 1n });

    pruner.recordAttestation({
      agentId,
      epoch: 1n,
      anchoredTimestamp: Date.now(),
      attestationDigest: digest,
    });
    expect(pruner.getRecordsByAgent(agentId)).toMatchObject([
      { agentId, epoch: 1n, attestationDigest: digest },
    ]);
  });

  it('uses zero sentinels for schema rejections without touching the epoch cache', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const schemaRejected = await relay.verifyAttestationProof({
      agentId: action('aa'),
      stateHash: action('11'),
      computationEpoch: 1n,
      x402ReceiptHash: action('bb'),
      zkProof: '0x123',
    });

    expect(schemaRejected).toMatchObject({
      valid: false,
      attestationDigest: zeroHash,
      agentId: zeroHash,
      epoch: 0n,
    });
    expect(schemaRejected.rejectionReason).toContain('Schema validation failed');
    expect(relay.knownAgentCount()).toBe(0);
  });
});
