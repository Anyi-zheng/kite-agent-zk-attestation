import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as Hex);

function frozenPath(path: readonly MerkleStep[]): readonly MerkleStep[] {
  return Object.freeze(path.map((step) => Object.freeze({ ...step })));
}

describe('verifyInclusionPathAtIndex frozen disclosures', () => {
  it('accepts deeply frozen paths for supported tree sizes without mutating them', () => {
    for (const size of [1, 2, 3, 5]) {
      const tree = new AgentStateTree(actions.slice(0, size));
      const root = tree.getRoot();
      for (let index = 0; index < size; index++) {
        const path = frozenPath(tree.getInclusionPath(index));
        const before = JSON.stringify(path);

        expect(Object.isFrozen(path)).toBe(true);
        expect(path.every((step) => Object.isFrozen(step))).toBe(true);
        expect(verifyInclusionPathAtIndex(actions[index], path, root, index, size)).toBe(true);
        expect(JSON.stringify(path)).toBe(before);
      }
    }
  });

  it('reuses a frozen path for matching and rejected claims without changing it', () => {
    const tree = new AgentStateTree(actions.slice(0, 5));
    const root = tree.getRoot();
    const path = frozenPath(tree.getInclusionPath(4));
    const before = JSON.stringify(path);

    expect(verifyInclusionPathAtIndex(actions[4], path, root, 4, 5)).toBe(true);
    expect(verifyInclusionPathAtIndex(actions[4], path, root, 3, 5)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[3], path, root, 4, 5)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[4], path, actions[0], 4, 5)).toBe(false);
    expect(JSON.stringify(path)).toBe(before);
  });

  it('rejects frozen malformed or sparse paths without throwing or mutating them', () => {
    const tree = new AgentStateTree(actions.slice(0, 2));
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    const extra = Object.freeze([
      ...path.map((step) => Object.freeze({ ...step })),
      Object.freeze({ hash: actions[2], position: 'left' as const }),
    ]);
    const wrongSide = Object.freeze([
      Object.freeze({ ...path[0], position: 'left' as const }),
    ]);
    const sparse = Object.freeze(new Array<MerkleStep>(1));

    expect(() => verifyInclusionPathAtIndex(actions[0], extra, root, 0, 2)).not.toThrow();
    expect(verifyInclusionPathAtIndex(actions[0], extra, root, 0, 2)).toBe(false);
    expect(extra).toHaveLength(2);
    expect(verifyInclusionPathAtIndex(actions[0], wrongSide, root, 0, 2)).toBe(false);
    expect(() => verifyInclusionPathAtIndex(actions[0], sparse, root, 0, 2)).not.toThrow();
    expect(verifyInclusionPathAtIndex(actions[0], sparse, root, 0, 2)).toBe(false);
    expect(JSON.stringify(sparse)).toBe('[null]');
  });
});
