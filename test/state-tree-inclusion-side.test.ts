import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, type MerkleStep } from '../src/state-tree.js';

const leaves = ['11', '22', '33', '44', '55'].map(x => ('0x' + x.repeat(32)) as Hex);

describe('inclusion path side validation', () => {
  const tree = new AgentStateTree(leaves);
  const root = tree.getRoot();
  const path = tree.getInclusionPath(0);

  it.each(['middle', 'LEFT', 'Right', '', null, undefined])(
    'rejects a step whose position is %s instead of left or right',
    position => {
      const forged = [{ ...path[0], position }] as unknown as MerkleStep[];
      expect(verifyInclusionPath(leaves[0], forged, root)).toBe(false);
    }
  );

  it('does not default an unknown side to the sibling position that would verify', () => {
    // path[0] is the right-hand sibling of leaf 0. Defaulting an unknown side to
    // "right" would rebuild the real root, so this must stay a rejection.
    expect(path[0].position).toBe('right');
    const forged = [{ ...path[0], position: 'middle' }, ...path.slice(1)] as unknown as MerkleStep[];
    expect(verifyInclusionPath(leaves[0], forged, root)).toBe(false);
  });

  it.each(leaves.map((_, index) => index))('rejects an unknown side at leaf index %i', index => {
    const steps = tree.getInclusionPath(index);
    if (steps.length === 0) return;
    const forged = [...steps];
    forged[0] = { ...forged[0], position: 'sideways' as MerkleStep['position'] };
    expect(verifyInclusionPath(leaves[index], forged, root)).toBe(false);
  });

  it('rejects a step with no position even when its hash is valid', () => {
    const forged = [{ hash: path[0].hash }] as unknown as MerkleStep[];
    expect(verifyInclusionPath(leaves[0], forged, root)).toBe(false);
  });

  it('rejects a sparse path array', () => {
    const sparse = new Array<MerkleStep>(1);
    expect(verifyInclusionPath(leaves[0], sparse, root)).toBe(false);
  });
});
