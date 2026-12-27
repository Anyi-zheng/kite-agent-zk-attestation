import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPathAtIndex } from '../src/index.js';

const actions = Array.from(
  { length: 129 },
  (_, index) => (`0x${(index + 1).toString(16).padStart(64, '0')}`) as Hex,
);

const boundarySizes = [10, 15, 16, 17, 31, 32, 33, 63, 64, 65, 96, 127, 128, 129];

describe('verifyInclusionPathAtIndex boundary coverage', () => {
  it('checks every index at promotion-heavy sizes around powers of two', () => {
    for (const size of boundarySizes) {
      // Reuse a small set of actions so duplicate leaves and promotion paths are
      // both exercised at sizes beyond the small exhaustive fixtures.
      const leaves = Array.from({ length: size }, (_, index) => actions[index % 7]);
      const tree = new AgentStateTree(leaves);
      const root = tree.getRoot();

      for (let index = 0; index < size; index++) {
        const path = tree.getInclusionPath(index);
        const action = tree.getLeaf(index);
        expect(verifyInclusionPathAtIndex(action, path, root, index, size)).toBe(true);

        const wrongIndex = (index + 1) % size;
        if (wrongIndex !== index) {
          expect(verifyInclusionPathAtIndex(action, path, root, wrongIndex, size)).toBe(false);
        }

        if (path.length > 0) {
          const tampered = path.map((step, stepIndex) => stepIndex === path.length - 1
            ? { ...step, hash: actions[0] }
            : step);
          expect(verifyInclusionPathAtIndex(action, tampered, root, index, size)).toBe(false);
          expect(verifyInclusionPathAtIndex(action, path.slice(0, -1), root, index, size)).toBe(false);
        }
      }
    }
  });

  it('preserves pre-append paths against the old root and leaf count', () => {
    const initialLeaves = actions.slice(0, 33);
    const tree = new AgentStateTree(initialLeaves);
    const oldRoot = tree.getRoot();
    const oldPath = tree.getInclusionPath(32);
    const oldAction = tree.getLeaf(32);

    for (const action of actions.slice(33, 65)) {
      tree.insertActionLeaf(action);
    }
    const newRoot = tree.getRoot();
    const newPath = tree.getInclusionPath(32);

    expect(newRoot).not.toBe(oldRoot);
    expect(verifyInclusionPathAtIndex(oldAction, oldPath, oldRoot, 32, 33)).toBe(true);
    expect(verifyInclusionPathAtIndex(oldAction, newPath, newRoot, 32, 65)).toBe(true);
    expect(verifyInclusionPathAtIndex(oldAction, oldPath, newRoot, 32, 33)).toBe(false);
    expect(verifyInclusionPathAtIndex(oldAction, newPath, newRoot, 32, 33)).toBe(false);
  });
});
