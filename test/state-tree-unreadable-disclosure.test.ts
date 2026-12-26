import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, type MerkleStep } from '../src/state-tree.js';

const leaf = (byte: string): Hex => `0x${byte.repeat(32)}` as Hex;
const leaves = ['11', '22', '33', '44'].map(leaf);

describe('verifyInclusionPath unreadable disclosures', () => {
  const tree = new AgentStateTree(leaves);
  const root = tree.getRoot();
  const validPath = tree.getInclusionPath(0);

  it('still verifies valid and mismatched paths normally', () => {
    expect(verifyInclusionPath(leaves[0], validPath, root)).toBe(true);
    expect(verifyInclusionPath(leaves[1], validPath, root)).toBe(false);
  });

  it('returns false when a step hash getter throws', () => {
    const path = validPath.map((step, index) => index === 0
      ? {
        position: step.position,
        get hash(): Hex {
          throw new Error('hash unavailable');
        },
      }
      : step) as unknown as MerkleStep[];

    expect(() => verifyInclusionPath(leaves[0], path, root)).not.toThrow();
    expect(verifyInclusionPath(leaves[0], path, root)).toBe(false);
  });

  it('returns false when a step position getter throws', () => {
    const path = validPath.map((step, index) => index === 0
      ? {
        hash: step.hash,
        get position(): 'left' | 'right' {
          throw new Error('position unavailable');
        },
      }
      : step) as unknown as MerkleStep[];

    expect(() => verifyInclusionPath(leaves[0], path, root)).not.toThrow();
    expect(verifyInclusionPath(leaves[0], path, root)).toBe(false);
  });

  it('returns false for a revoked proxy step or path instead of throwing', () => {
    const revokedStep = Proxy.revocable({ ...validPath[0] }, {});
    revokedStep.revoke();
    expect(verifyInclusionPath(
      leaves[0],
      [revokedStep.proxy, ...validPath.slice(1)] as unknown as MerkleStep[],
      root,
    )).toBe(false);

    const revokedPath = Proxy.revocable([...validPath], {});
    revokedPath.revoke();
    expect(verifyInclusionPath(
      leaves[0],
      revokedPath.proxy as unknown as MerkleStep[],
      root,
    )).toBe(false);
  });

  it('returns false when reading a path slot throws', () => {
    const path: MerkleStep[] = [];
    Object.defineProperty(path, 0, {
      enumerable: true,
      configurable: true,
      get() {
        throw new Error('slot unavailable');
      },
    });
    path.length = 1;

    expect(() => verifyInclusionPath(leaves[0], path, root)).not.toThrow();
    expect(verifyInclusionPath(leaves[0], path, root)).toBe(false);
  });
});
