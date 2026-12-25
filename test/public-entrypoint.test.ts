import { describe, it, expect } from 'vitest';
import * as api from '../src/index.js';

describe('public package entrypoint', () => {
  it('exports the documented classes, helpers and schema', () => {
    expect(api.KiteZKAttestationRelay).toBeTypeOf('function');
    expect(api.AgentStateTree).toBeTypeOf('function');
    expect(api.verifyInclusionPath).toBeTypeOf('function');
    expect(api.verifyInclusionPathAtIndex).toBeTypeOf('function');
    expect(api.BatchAttestationPipeline).toBeTypeOf('function');
    expect(api.SnarkRecursionOptimizer).toBeTypeOf('function');
    expect(api.AttestationPrunerDaemon).toBeTypeOf('function');
    expect(api.executeWithJitterRetry).toBeTypeOf('function');
    expect(api.AgentExecutionProofSchema.safeParse).toBeTypeOf('function');
  });

  it('exposes the shipped network configuration through the entrypoint', () => {
    expect(new api.KiteZKAttestationRelay().getNetworkConfig()).toEqual(api.KITE_TESTNET_CONFIG);
    expect(api.KITE_MAINNET_CONFIG.chainId).not.toBe(api.KITE_TESTNET_CONFIG.chainId);
  });

  it('keeps the exported proof schema usable', () => {
    const proof = {
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch: 1n,
      x402ReceiptHash: '0x' + '33'.repeat(32),
      zkProof: '0x1234',
    };
    expect(api.AgentExecutionProofSchema.safeParse(proof).success).toBe(true);
  });

  it('verifies an indexed inclusion path through the exported helper', () => {
    const leafA = ('0x' + '11'.repeat(32)) as `0x${string}`;
    const leafB = ('0x' + '22'.repeat(32)) as `0x${string}`;
    const tree = new api.AgentStateTree([leafA, leafB]);
    const root = tree.getRoot();

    expect(api.verifyInclusionPathAtIndex(leafA, tree.getInclusionPath(0), root, 0, 2)).toBe(true);
    expect(api.verifyInclusionPathAtIndex(leafA, tree.getInclusionPath(0), root, 1, 2)).toBe(false);
  });
});
