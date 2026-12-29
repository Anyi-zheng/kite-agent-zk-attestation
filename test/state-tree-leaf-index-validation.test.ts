import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree } from '../src/state-tree.js';

const leaf = ('0x' + '11'.repeat(32)) as Hex;

describe('AgentStateTree.getLeaf index type validation', () => {
  const tree = new AgentStateTree([leaf]);

  it.each([
    ['numeric string', '0'],
    ['bigint', 0n],
    ['null', null],
    ['undefined', undefined],
    ['boolean', true],
    ['object', {}],
  ])('rejects non-number index %s with RangeError', (_label, index) => {
    expect(() => tree.getLeaf(index as never)).toThrow(RangeError);
  });

  it('still returns the stored leaf for a valid zero-based index', () => {
    expect(tree.getLeaf(0)).toBe(leaf);
    expect(tree.getLeafCount()).toBe(1);
  });
});
