import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree } from '../src/state-tree.js';

const first = ('0x' + '11'.repeat(32)) as Hex;
const second = ('0x' + '22'.repeat(32)) as Hex;
const invalidLeaf = 'Action leaves must be 32-byte hex digests';

describe('AgentStateTree constructor indexed input snapshot', () => {
  it('reads indexed leaves instead of a caller-overridden Symbol.iterator', () => {
    const input = [first, second];
    let iteratorCalled = false;
    Object.defineProperty(input, Symbol.iterator, {
      value: () => {
        iteratorCalled = true;
        return [second][Symbol.iterator]();
      },
    });

    const tree = new AgentStateTree(input);

    expect(iteratorCalled).toBe(false);
    expect(tree.getLeaves()).toEqual([first, second]);
    expect(tree.getRoot()).toBe(new AgentStateTree([first, second]).getRoot());
  });

  it('rejects a malformed stored slot even when a custom iterator hides it', () => {
    const input = [first, '0x1234' as Hex];
    Object.defineProperty(input, Symbol.iterator, {
      value: function* () {
        yield first;
      },
    });

    expect(() => new AgentStateTree(input)).toThrow(invalidLeaf);
  });

  it('rejects a sparse stored slot even when a custom iterator yields valid leaves', () => {
    const input = new Array<Hex>(2);
    input[1] = first;
    Object.defineProperty(input, Symbol.iterator, {
      value: function* () {
        yield first;
      },
    });

    expect(() => new AgentStateTree(input)).toThrow(invalidLeaf);
  });
});
