import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPath } from '../src/state-tree.js';

const digests = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as Hex);

function frozenPath(path: readonly MerkleStep[]): readonly MerkleStep[] {
  return Object.freeze(path.map((step) => Object.freeze({ ...step })));
}

describe('verifyInclusionPath frozen disclosures', () => {
  it('accepts a deeply frozen inclusion path without mutating it', () => {
    const tree = new AgentStateTree(digests);
    const root = tree.getRoot();
    for (let index = 0; index < digests.length; index++) {
      const raw = tree.getInclusionPath(index);
      const before = JSON.stringify(raw);
      const path = frozenPath(raw);

      expect(Object.isFrozen(path)).toBe(true);
      expect(path.every((step) => Object.isFrozen(step))).toBe(true);
      expect(verifyInclusionPath(digests[index], path, root)).toBe(true);
      expect(JSON.stringify(path)).toBe(before);
    }
  });

  it('reuses a frozen path for matching and mismatched actions', () => {
    const tree = new AgentStateTree(digests);
    const path = frozenPath(tree.getInclusionPath(2));
    const root = tree.getRoot();

    expect(verifyInclusionPath(digests[2], path, root)).toBe(true);
    expect(verifyInclusionPath(digests[1], path, root)).toBe(false);
    expect(verifyInclusionPath(digests[2], path, digests[2])).toBe(false);
  });

  it('returns false for frozen malformed steps instead of throwing or mutating them', () => {
    const tree = new AgentStateTree(digests.slice(0, 3));
    const root = tree.getRoot();
    const base = tree.getInclusionPath(0);
    const malformed = Object.freeze([
      ...base.map((step) => Object.freeze({ ...step })),
      Object.freeze({ hash: digests[0], position: 'up' as MerkleStep['position'] }),
    ]);

    expect(() => verifyInclusionPath(digests[0], malformed, root)).not.toThrow();
    expect(verifyInclusionPath(digests[0], malformed, root)).toBe(false);
    expect(malformed[malformed.length - 1].position).toBe('up');
  });
});
