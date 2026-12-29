import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

describe('AgentStateTree snapshot restore isolation', () => {
  it('rebuilds an equivalent tree from getLeaves without sharing future appends', () => {
    const actions = [leaf('11'), leaf('22'), leaf('33')];
    const original = new AgentStateTree(actions);
    const restored = new AgentStateTree(original.getLeaves());

    expect(restored.getLeaves()).toEqual(actions);
    expect(restored.getRoot()).toBe(original.getRoot());
    for (let index = 0; index < actions.length; index++) {
      const path = original.getInclusionPath(index);
      expect(restored.getInclusionPath(index)).toEqual(path);
      expect(verifyInclusionPath(actions[index], restored.getInclusionPath(index), restored.getRoot())).toBe(true);
    }

    const appended = leaf('44');
    original.insertActionLeaf(appended);

    expect(original.getLeafCount()).toBe(4);
    expect(original.getLeaves()).toEqual([...actions, appended]);
    expect(restored.getLeafCount()).toBe(3);
    expect(restored.getLeaves()).toEqual(actions);
    expect(restored.getRoot()).not.toBe(original.getRoot());
    expect(() => restored.getLeaf(3)).toThrow(RangeError);
    expect(verifyInclusionPath(appended, original.getInclusionPath(3), original.getRoot())).toBe(true);

    const restoredAppend = leaf('55');
    restored.insertActionLeaf(restoredAppend);

    expect(restored.getLeaves()).toEqual([...actions, restoredAppend]);
    expect(restored.getLeafCount()).toBe(4);
    expect(original.getLeaves()).toEqual([...actions, appended]);
    expect(original.getRoot()).not.toBe(restored.getRoot());
  });

  it('restores the empty sentinel as an independent empty tree', () => {
    const empty = new AgentStateTree();
    const restored = new AgentStateTree(empty.getLeaves());

    expect(restored.getLeafCount()).toBe(0);
    expect(restored.getRoot()).toBe(empty.getRoot());

    restored.insertActionLeaf(leaf('11'));
    expect(empty.getLeafCount()).toBe(0);
    expect(restored.getLeafCount()).toBe(1);
  });
});
