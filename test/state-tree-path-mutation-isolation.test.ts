import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaves = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}` as Hex);

describe('AgentStateTree inclusion path isolation', () => {
  it('returns fresh path arrays and step objects on every call', () => {
    const tree = new AgentStateTree(leaves);
    tree.getRoot();
    const first = tree.getInclusionPath(2);
    const second = tree.getInclusionPath(2);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    for (let i = 0; i < first.length; i++) {
      expect(first[i]).not.toBe(second[i]);
    }
  });

  it('ignores caller mutation of returned paths and keeps cached levels intact', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const expectedPaths = leaves.map((_, index) => tree.getInclusionPath(index));

    const returned = tree.getInclusionPath(2);
    returned.reverse();
    returned.push({ hash: ('0x' + 'ff'.repeat(32)) as Hex, position: 'left' });
    returned[0].hash = ('0x' + '00'.repeat(32)) as Hex;
    returned[0].position = returned[0].position === 'left' ? 'right' : 'left';

    expect(tree.getRoot()).toBe(root);
    expect(tree.getLeaves()).toEqual(leaves);
    expect(leaves.map((_, index) => tree.getInclusionPath(index))).toEqual(expectedPaths);
    for (let index = 0; index < leaves.length; index++) {
      expect(verifyInclusionPath(leaves[index], tree.getInclusionPath(index), root)).toBe(true);
    }
  });

  it('keeps append results consistent after a previously returned path is mutated', () => {
    const tree = new AgentStateTree(leaves);
    tree.getRoot();
    const path = tree.getInclusionPath(1);
    path.length = 0;

    const appended = ('0x' + '66'.repeat(32)) as Hex;
    tree.insertActionLeaf(appended);
    const rebuilt = new AgentStateTree([...leaves, appended]);

    expect(tree.getRoot()).toBe(rebuilt.getRoot());
    for (let index = 0; index <= leaves.length; index++) {
      expect(tree.getInclusionPath(index)).toEqual(rebuilt.getInclusionPath(index));
    }
    expect(verifyInclusionPath(appended, tree.getInclusionPath(5), tree.getRoot())).toBe(true);
  });
});
