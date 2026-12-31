import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import { AttestationPrunerDaemon } from '../src/pruner.js';
import { executeWithJitterRetry } from '../src/utils/retry-backoff.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const reference = readFileSync(
  fileURLToPath(new URL('../docs/error-reference.md', import.meta.url)),
  'utf8'
);

const proof = (overrides: Partial<AgentExecutionProof> = {}): AgentExecutionProof => ({
  agentId: `0x${'aa'.repeat(32)}`,
  stateHash: `0x${'11'.repeat(32)}`,
  computationEpoch: 2n,
  x402ReceiptHash: `0x${'22'.repeat(32)}`,
  zkProof: '0x1234',
  ...overrides,
});

function expectDocumented(message: string): void {
  expect(reference).toContain(`\`${message}`);
}

describe('error reference documentation', () => {
  it('documents relay constructor, verification and cache messages', async () => {
    const relayErrors: Array<[string, unknown]> = [
      ['Network config must be an object', null],
      ['Network name must not be empty', { ...KITE_TESTNET_CONFIG, name: '  ' }],
      ['Network chain ID must be a positive safe integer', { ...KITE_TESTNET_CONFIG, chainId: 0 }],
      ['Network contract address must not be the zero address', {
        ...KITE_TESTNET_CONFIG,
        contractAddress: `0x${'00'.repeat(20)}`,
      }],
      ['Proof verifier must be a function when provided', undefined],
    ];
    for (const [message, config] of relayErrors) {
      expectDocumented(message);
      if (message === 'Proof verifier must be a function when provided') {
        expect(() => new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, 1 as never)).toThrow(message);
      } else {
        expect(() => new KiteZKAttestationRelay(config as never)).toThrow(message);
      }
    }

    const noVerifier = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG);
    const schemaRejected = await noVerifier.verifyAttestationProof({});
    expect(schemaRejected.valid).toBe(false);
    expect(schemaRejected.rejectionReason).toContain('Schema validation failed:');
    expectDocumented('Schema validation failed:');

    const missingVerifier = await noVerifier.verifyAttestationProof(proof());
    expect(missingVerifier.rejectionReason).toBe('No proof verifier configured');
    expectDocumented('No proof verifier configured');

    const failing = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => false);
    expect((await failing.verifyAttestationProof(proof())).rejectionReason)
      .toBe('Proof verification failed');
    expectDocumented('Proof verification failed');

    const throwing = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      throw new Error('boom');
    });
    expect((await throwing.verifyAttestationProof(proof())).rejectionReason)
      .toBe('Proof verifier unavailable');
    expectDocumented('Proof verifier unavailable');

    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    expect((await relay.verifyAttestationProof(proof({ computationEpoch: 2n }))).valid).toBe(true);
    const replay = await relay.verifyAttestationProof(proof({ computationEpoch: 2n }));
    expect(replay.rejectionReason).toContain('Epoch rollback or replay detected: current epoch 2 <= registered 2');
    expectDocumented('Epoch rollback or replay detected: current epoch <n> <= registered <n>');

    expect(() => relay.computeAttestationDigest({} as never)).toThrow('Invalid attestation proof:');
    expectDocumented('Invalid attestation proof:');
    expect(() => relay.lastAcceptedEpoch('not-hex' as never))
      .toThrow('agentId must be a 32-byte hex string');
    expectDocumented('agentId must be a 32-byte hex string');
  });

  it('documents pipeline validation and rejection messages', async () => {
    expect(() => new BatchAttestationPipeline(undefined as never))
      .toThrow('relay must provide a verifyAttestationProof function');
    expectDocumented('relay must provide a verifyAttestationProof function');

    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pipeline = new BatchAttestationPipeline(relay);
    await expect(pipeline.processBatch({ proofs: 'nope' as never }))
      .rejects.toThrow('request.proofs must be an array of attestation proofs');
    expectDocumented('request.proofs must be an array of attestation proofs');

    const ordering = await pipeline.processBatch({
      proofs: [proof({ computationEpoch: 2n }), proof({ computationEpoch: 2n })],
      strictEpochOrdering: true,
    });
    expect(ordering.rejections[0].reason)
      .toContain('Strict ordering violation: epoch 2 is not strictly greater than previous batch epoch 2');
    expectDocumented('Strict ordering violation: epoch <n> is not strictly greater than previous batch epoch <n>');
  });

  it('documents pruner constructor, entry and filter messages', async () => {
    expect(() => new AttestationPrunerDaemon(-1)).toThrow('defaultMaxAgeMs must be a non-negative finite number');
    expectDocumented('defaultMaxAgeMs must be a non-negative finite number');
    expect(() => new AttestationPrunerDaemon(1000, 0))
      .toThrow('maxRetainedCapacity must be a positive safe integer');
    expectDocumented('maxRetainedCapacity must be a positive safe integer');

    const pruner = new AttestationPrunerDaemon();
    expect(() => pruner.recordAttestation(null as never)).toThrow('entry must be an object');
    expectDocumented('entry must be an object');
    expect(() => pruner.recordAttestation({
      agentId: `0x${'aa'.repeat(32)}`,
      epoch: 1n,
      anchoredTimestamp: 0,
      attestationDigest: `0x${'bb'.repeat(32)}`,
    })).toThrow('anchoredTimestamp must be a positive finite number');
    expectDocumented('anchoredTimestamp must be a positive finite number');
    expect(() => pruner.previewPrune({ targetAgentIds: ['not-hex'] as never }))
      .toThrow('targetAgentIds entries must be hex strings');
    expectDocumented('targetAgentIds entries must be hex strings');
  });

  it('documents retry validation messages', async () => {
    await expect(executeWithJitterRetry(undefined as never)).rejects.toThrow('operation must be a function');
    expectDocumented('operation must be a function');
    await expect(executeWithJitterRetry(() => 1, { maxRetries: -1 }))
      .rejects.toThrow('maxRetries must be a non-negative safe integer');
    expectDocumented('maxRetries must be a non-negative safe integer');
    await expect(executeWithJitterRetry(() => 1, { baseDelayMs: -1 }))
      .rejects.toThrow('baseDelayMs must be a non-negative finite number');
    expectDocumented('baseDelayMs must be a non-negative finite number');
  });
});
