import { describe, it, expect } from 'vitest';
import { AgentStateTree } from '../src/state-tree.js';
import type { Hex } from 'viem';

const leaf = ('0x' + '11'.repeat(32)) as Hex;

describe('AgentStateTree.getInclusionPath index validation', () => {
  const tree = new AgentStateTree([leaf]);

  it.each([
    ['numeric string', '0'],
    ['bigint', 0n],
    ['null', null],
    ['undefined', undefined],
    ['boolean', true],
    ['object', {}],
  ])('rejects non-number index %s with RangeError', (_label, index) => {
    expect(() => tree.getInclusionPath(index as never)).toThrow(RangeError);
  });

  it('rejects unsafe or negative safe integer indices with RangeError', () => {
    for (const index of [Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER]) {
      expect(() => tree.getInclusionPath(index)).toThrow(RangeError);
    }
  });
});
