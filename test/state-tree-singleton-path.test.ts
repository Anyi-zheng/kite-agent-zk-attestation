import { describe, it, expect } from 'vitest';
import { type Hex, keccak256, concatHex, zeroHash } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const only = leaf('11');
const second = leaf('22');

describe('singleton state tree inclusion path', () => {
  it('returns an empty path for the only action and verifies it against the root', () => {
    const tree = new AgentStateTree([only]);

    expect(tree.getLeafCount()).toBe(1);
    expect(tree.getInclusionPath(0)).toEqual([]);
    // The single-leaf root is the tagged leaf hash, never the empty-tree sentinel.
    expect(tree.getRoot()).toBe(keccak256(concatHex(['0x00', only])));
    expect(tree.getRoot()).not.toBe(zeroHash);
    expect(verifyInclusionPath(only, tree.getInclusionPath(0), tree.getRoot())).toBe(true);
  });

  it('keeps the empty path when the first leaf arrives through insertActionLeaf', () => {
    const grown = new AgentStateTree();
    grown.insertActionLeaf(only);

    expect(grown.getLeaves()).toEqual([only]);
    expect(grown.getInclusionPath(0)).toEqual([]);
    expect(grown.getRoot()).toBe(new AgentStateTree([only]).getRoot());
    expect(verifyInclusionPath(only, [], grown.getRoot())).toBe(true);
  });

  it('replaces the empty singleton path with one sibling step after a second append', () => {
    const tree = new AgentStateTree([only]);
    const singletonPath = tree.getInclusionPath(0);
    expect(singletonPath).toEqual([]);

    tree.insertActionLeaf(second);

    const root = tree.getRoot();
    const rightLeafHash = keccak256(concatHex(['0x00', second]));
    const firstPath = tree.getInclusionPath(0);
    expect(firstPath).toEqual([{ hash: rightLeafHash, position: 'right' }]);
    expect(tree.getInclusionPath(1)).toEqual([
      { hash: keccak256(concatHex(['0x00', only])), position: 'left' },
    ]);
    expect(verifyInclusionPath(only, firstPath, root)).toBe(true);
    expect(verifyInclusionPath(second, tree.getInclusionPath(1), root)).toBe(true);
    // The previously returned singleton path no longer matches the two-leaf root.
    expect(verifyInclusionPath(only, singletonPath, root)).toBe(false);
  });
});
