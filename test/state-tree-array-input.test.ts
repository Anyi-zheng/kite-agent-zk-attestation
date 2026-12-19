import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree } from '../src/state-tree.js';

const leaf = ('0x' + '11'.repeat(32)) as Hex;

describe('AgentStateTree constructor input validation', () => {
  it('rejects non-array inputs before iterating them', () => {
    for (const bad of [null, 'not-an-array', 42, {}, new Set([leaf])]) {
      expect(() => new AgentStateTree(bad as never)).toThrow(TypeError);
      expect(() => new AgentStateTree(bad as never)).toThrow('initialLeaves must be an array');
    }
  });

  it('still treats an omitted argument as an empty tree', () => {
    const tree = new AgentStateTree();
    expect(tree.getLeafCount()).toBe(0);
    expect(tree.getRoot()).toBe('0x' + '00'.repeat(32));
  });

  it('accepts a valid array of digests', () => {
    const tree = new AgentStateTree([leaf]);
    expect(tree.getLeaves()).toEqual([leaf]);
  });
});
