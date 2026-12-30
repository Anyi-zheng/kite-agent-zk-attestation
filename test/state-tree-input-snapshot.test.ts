import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const first = ('0x' + '11'.repeat(32)) as Hex;
const second = ('0x' + '22'.repeat(32)) as Hex;

describe('initial state-tree input snapshot', () => {
  it('validates and commits the same single read of an accessor leaf', () => {
    let reads = 0;
    const input: Hex[] = [];
    Object.defineProperty(input, 0, {
      get: () => ++reads === 1 ? first : second,
      enumerable: true,
    });
    const tree = new AgentStateTree(input);

    // 根和披露证明必须对应首次捕获并校验的动作，不能在存储阶段重读成另一条动作。
    expect(tree.getLeaves()).toEqual([first]);
    expect(tree.getRoot()).toBe(new AgentStateTree([first]).getRoot());
    expect(verifyInclusionPath(first, tree.getInclusionPath(0), tree.getRoot())).toBe(true);
    expect(reads).toBe(1);
  });

  it('does not copy an invalid replacement written by a later input getter', () => {
    const input: Hex[] = [first, second];
    Object.defineProperty(input, 1, {
      get: () => {
        input[0] = '0x01';
        return second;
      },
    });
    const tree = new AgentStateTree(input);

    // 后续槽位可以修改调用方数组；已捕获的前一条合法叶子仍是本次构造的输入。
    expect(input[0]).toBe('0x01');
    expect(tree.getLeaves()).toEqual([first, second]);
    expect(tree.getRoot()).toBe(new AgentStateTree([first, second]).getRoot());
  });

  it('still rejects a malformed first read and sparse input slots', () => {
    for (const value of ['0x01', undefined]) {
      const input: Hex[] = [];
      Object.defineProperty(input, 0, { get: () => value });
      expect(() => new AgentStateTree(input)).toThrow('32-byte');
    }
    expect(() => new AgentStateTree(new Array<Hex>(1))).toThrow('32-byte');
    const input: Hex[] = ['0x01', second];
    Object.defineProperty(input, 1, { get: () => { throw new Error('later slot must not be read'); } });
    // 首项已非法时立即退出，不为捕获快照而遍历剩余潜在大数组或触发后续 getter。
    expect(() => new AgentStateTree(input)).toThrow('32-byte');
  });

  it('returns detached leaf snapshots that cannot change tree contents after appending', () => {
    const tree = new AgentStateTree([first, second]);
    const root = tree.getRoot();
    const snapshot = tree.getLeaves();
    const third = ('0x' + '33'.repeat(32)) as Hex;

    expect(snapshot).not.toBe(tree.getLeaves());
    snapshot[0] = second;
    snapshot.push(third);
    snapshot.length = 1;

    expect(tree.getLeafCount()).toBe(2);
    expect(tree.getLeaves()).toEqual([first, second]);
    expect(tree.getRoot()).toBe(root);

    tree.insertActionLeaf(third);
    expect(snapshot).toEqual([second]);
    expect(tree.getLeaves()).toEqual([first, second, third]);
    expect(tree.getRoot()).toBe(new AgentStateTree([first, second, third]).getRoot());
  });
});
