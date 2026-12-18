import { describe, it, expect } from 'vitest';
import { type Hex, concatHex, keccak256 } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leafA = ('0x' + '11'.repeat(32)) as Hex;
const leafB = ('0x' + '22'.repeat(32)) as Hex;

const leafHash = (leaf: Hex): Hex => keccak256(concatHex(['0x00', leaf]));
const pairHash = (left: Hex, right: Hex): Hex => keccak256(concatHex(['0x01', left, right]));

describe('AgentStateTree duplicate action leaves', () => {
  it('commits each duplicate occurrence as a separate leaf', () => {
    const duplicates = new AgentStateTree([leafA, leafA]);
    expect(duplicates.getRoot()).toBe(pairHash(leafHash(leafA), leafHash(leafA)));
    expect(duplicates.getRoot()).not.toBe(new AgentStateTree([leafA]).getRoot());
    expect(duplicates.getRoot()).not.toBe(new AgentStateTree([leafA, leafB]).getRoot());
  });

  it('produces a verifiable path for every duplicate position', () => {
    const tree = new AgentStateTree([leafA, leafA]);
    const root = tree.getRoot();
    const firstPath = tree.getInclusionPath(0);
    const secondPath = tree.getInclusionPath(1);

    expect(firstPath).toEqual([{ hash: leafHash(leafA), position: 'right' }]);
    expect(secondPath).toEqual([{ hash: leafHash(leafA), position: 'left' }]);
    expect(verifyInclusionPath(leafA, firstPath, root)).toBe(true);
    expect(verifyInclusionPath(leafA, secondPath, root)).toBe(true);
    expect(verifyInclusionPath(leafB, firstPath, root)).toBe(false);
  });

  it('keeps duplicate multiplicity and paths consistent after appending', () => {
    const tree = new AgentStateTree([leafA, leafA]);
    tree.insertActionLeaf(leafA);
    const fresh = new AgentStateTree([leafA, leafA, leafA]);
    const root = tree.getRoot();

    expect(root).toBe(fresh.getRoot());
    expect(root).not.toBe(new AgentStateTree([leafA, leafA]).getRoot());
    for (let index = 0; index < 3; index++) {
      expect(tree.getInclusionPath(index)).toEqual(fresh.getInclusionPath(index));
      expect(verifyInclusionPath(leafA, tree.getInclusionPath(index), root)).toBe(true);
    }
  });
});
