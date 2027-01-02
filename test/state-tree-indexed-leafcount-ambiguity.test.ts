import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leaves = ['11', '22', '33', '44', '55'].map((byte) => ('0x' + byte.repeat(32)) as Hex);

const acceptedCounts = (
  action: Hex,
  path: ReturnType<AgentStateTree['getInclusionPath']>,
  root: Hex,
  index: number,
  candidates: readonly number[]
): number[] => candidates.filter((leafCount) =>
  verifyInclusionPathAtIndex(action, path, root, index, leafCount));

describe('verifyInclusionPathAtIndex leaf count matching', () => {
  // A five-leaf tree has four promoted-away positions that can be filled in
  // without changing the depth of the path for index 0: the same sibling steps
  // rebuild the same root for leaf counts 5 through 8. The helper only checks
  // that the path's depth matches the claimed count, so callers must take the
  // count from the same trusted snapshot as the root.
  const tree = new AgentStateTree(leaves);
  const root = tree.getRoot();

  it('accepts the same path for every count with the same tree shape', () => {
    const counts = [3, 4, 5, 6, 7, 8, 9];
    expect(acceptedCounts(leaves[0], tree.getInclusionPath(0), root, 0, counts))
      .toEqual([5, 6, 7, 8]);
    expect(acceptedCounts(leaves[0], tree.getInclusionPath(0), root, 0, [4, 9]))
      .toEqual([]);
  });

  it('restricts promoted leaves to counts that leave them promoted', () => {
    const counts = [4, 5, 6, 7, 8, 9];
    expect(acceptedCounts(leaves[4], tree.getInclusionPath(4), root, 4, counts))
      .toEqual([5]);
  });

  it('still rejects a mismatched index when the count has the same shape', () => {
    const path = tree.getInclusionPath(0);
    expect(verifyInclusionPathAtIndex(leaves[0], path, root, 1, 6)).toBe(false);
    expect(verifyInclusionPathAtIndex(leaves[0], path, root, 0, 6)).toBe(true);
  });
});
