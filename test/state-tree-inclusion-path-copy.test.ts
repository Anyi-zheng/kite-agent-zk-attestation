import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaves = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}` as Hex);

describe('AgentStateTree inclusion path snapshots', () => {
  it('returns detached step objects that cannot alter later proofs', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(1);
    const original = path.map((step) => ({ ...step }));

    path[0]!.hash = leaves[0];
    path[0]!.position = path[0]!.position === 'left' ? 'right' : 'left';
    path.push({ hash: leaves[2], position: 'left' });

    const next = tree.getInclusionPath(1);
    expect(next).toEqual(original);
    expect(verifyInclusionPath(leaves[1], next, root)).toBe(true);
    expect(verifyInclusionPath(leaves[1], path, root)).toBe(false);
    expect(tree.getRoot()).toBe(root);
  });

  it('returns a fresh path array on each call', () => {
    const tree = new AgentStateTree(leaves);
    const first = tree.getInclusionPath(0);
    const second = tree.getInclusionPath(0);

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);
  });
});
