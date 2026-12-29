import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import * as api from '../src/index.js';

const runtimeFunctions = [
  'KiteZKAttestationRelay',
  'AgentStateTree',
  'verifyInclusionPath',
  'verifyInclusionPathAtIndex',
  'BatchAttestationPipeline',
  'SnarkRecursionOptimizer',
  'AttestationPrunerDaemon',
  'executeWithJitterRetry',
  'serializeAgentExecutionProof',
  'deserializeAgentExecutionProof',
  'computeProofItemDigest',
  'computeBatchCommitment',
] as const;

describe('public package entrypoint exports', () => {
  it.each(runtimeFunctions)('exports %s from the package root', (name) => {
    expect((api as Record<string, unknown>)[name]).toBeTypeOf('function');
  });

  it('exports the schema and both frozen network configs', () => {
    expect(api.AgentExecutionProofSchema.safeParse).toBeTypeOf('function');
    expect(api.KITE_TESTNET_CONFIG.chainId).toBe(2368);
    expect(api.KITE_MAINNET_CONFIG.chainId).toBe(2366);
    expect(Object.isFrozen(api.KITE_TESTNET_CONFIG)).toBe(true);
    expect(Object.isFrozen(api.KITE_MAINNET_CONFIG)).toBe(true);
  });

  it('derives inclusion, JSON codec and batch commitment values through the root exports', () => {
    const leaves = ['11', '22', '33'].map(byte => ('0x' + byte.repeat(32)) as Hex);
    const tree = new api.AgentStateTree(leaves);
    const root = tree.getRoot();
    expect(api.verifyInclusionPathAtIndex(leaves[2], tree.getInclusionPath(2), root, 2, 3)).toBe(true);
    expect(api.verifyInclusionPathAtIndex(leaves[2], tree.getInclusionPath(2), root, 1, 3)).toBe(false);

    const proof = {
      agentId: leaves[0],
      stateHash: root,
      computationEpoch: 42n,
      x402ReceiptHash: leaves[1],
      zkProof: '0x1234',
    };
    const serialized = api.serializeAgentExecutionProof(proof);
    expect(api.deserializeAgentExecutionProof(JSON.parse(JSON.stringify(serialized)))).toEqual(proof);

    const itemDigest = api.computeProofItemDigest(proof);
    expect(api.computeBatchCommitment([itemDigest])).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
