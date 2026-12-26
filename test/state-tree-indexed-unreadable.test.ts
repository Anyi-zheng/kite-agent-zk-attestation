import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leafA = ('0x' + '11'.repeat(32)) as Hex;
const leafB = ('0x' + '22'.repeat(32)) as Hex;
const leafC = ('0x' + '33'.repeat(32)) as Hex;

describe('verifyInclusionPathAtIndex unreadable disclosures', () => {
  const tree = new AgentStateTree([leafA, leafB, leafC]);
  const root = tree.getRoot();
  const validPath = tree.getInclusionPath(0);

  it('still verifies a normal indexed disclosure', () => {
    expect(verifyInclusionPathAtIndex(leafA, validPath, root, 0, 3)).toBe(true);
    expect(verifyInclusionPathAtIndex(leafA, validPath, root, 1, 3)).toBe(false);
  });

  it('returns false when a step position getter throws', () => {
    const path = validPath.map((step, index) => index === 0
      ? {
        get position(): 'left' | 'right' {
          throw new Error('position unavailable');
        },
        hash: step.hash,
      }
      : step) as unknown as MerkleStep[];

    expect(() => verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).not.toThrow();
    expect(verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).toBe(false);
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

    expect(() => verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).not.toThrow();
    expect(verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).toBe(false);
  });

  it('returns false when reading a path index throws', () => {
    const path = [...validPath];
    Object.defineProperty(path, 0, {
      get() {
        throw new Error('step unavailable');
      },
      enumerable: true,
    });

    expect(() => verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).not.toThrow();
    expect(verifyInclusionPathAtIndex(leafA, path, root, 0, 3)).toBe(false);
  });

  it('returns false for a revoked proxy instead of throwing', () => {
    const { proxy, revoke } = Proxy.revocable(validPath, {});
    revoke();

    expect(() => verifyInclusionPathAtIndex(leafA, proxy, root, 0, 3)).not.toThrow();
    expect(verifyInclusionPathAtIndex(leafA, proxy, root, 0, 3)).toBe(false);
  });
});
