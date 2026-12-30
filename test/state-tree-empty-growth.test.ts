import { describe, expect, it } from 'vitest';
import { zeroHash, type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const a = leaf('11');
const b = leaf('22');
const c = leaf('33');

describe('AgentStateTree growing from an empty tree', () => {
  it('ignores an earlier empty-tree root query when leaves are inserted afterwards', () => {
    const tree = new AgentStateTree();
    const emptyRoot = tree.getRoot();
    expect(emptyRoot).toBe(zeroHash);

    tree.insertActionLeaf(a);
    tree.insertActionLeaf(b);
    tree.insertActionLeaf(c);

    // The zero sentinel is not a membership commitment: the grown tree has a
    // real root and valid inclusion paths for every inserted action.
    const root = tree.getRoot();
    expect(root).not.toBe(emptyRoot);
    expect(tree.getLeaves()).toEqual([a, b, c]);
    for (let index = 0; index < 3; index++) {
      expect(verifyInclusionPath(tree.getLeaves()[index], tree.getInclusionPath(index), root)).toBe(true);
    }
    expect(verifyInclusionPath(a, [], emptyRoot)).toBe(false);
  });

  it('matches a tree built from the same ordered leaves after inserting one by one', () => {
    const grown = new AgentStateTree();
    grown.getRoot(); // prime the empty state before any leaf exists
    grown.insertActionLeaf(a);
    expect(grown.getRoot()).toBe(new AgentStateTree([a]).getRoot());
    grown.insertActionLeaf(b);
    expect(grown.getRoot()).toBe(new AgentStateTree([a, b]).getRoot());
    grown.insertActionLeaf(c);
    expect(grown.getRoot()).toBe(new AgentStateTree([a, b, c]).getRoot());

    for (let index = 0; index < 3; index++) {
      expect(grown.getInclusionPath(index)).toEqual(new AgentStateTree([a, b, c]).getInclusionPath(index));
    }
    expect(grown.getLeafCount()).toBe(3);
  });
});
