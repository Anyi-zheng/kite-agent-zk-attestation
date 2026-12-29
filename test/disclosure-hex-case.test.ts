import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const actions = ['11', '22', '33', '44', '55'].map((byte) => ('0x' + byte.repeat(32)) as Hex);
const upper = (value: Hex) => ('0x' + value.slice(2).toUpperCase()) as Hex;

describe('verifyInclusionPath disclosure casing', () => {
  it('accepts uppercase digest fields regardless of the original leaf casing', () => {
    const tree = new AgentStateTree(actions);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(2);
    const upperPath = path.map((step) => ({ ...step, hash: upper(step.hash) }));

    expect(verifyInclusionPath(upper(actions[2]), upperPath, upper(root))).toBe(true);
    expect(verifyInclusionPath(actions[2], upperPath, root)).toBe(true);
  });

  it('accepts mixed-case sibling hashes across steps', () => {
    const tree = new AgentStateTree(actions);
    const root = tree.getRoot();
    const mixedPath = tree.getInclusionPath(2)
      .map((step, i) => (i % 2 === 0 ? { ...step, hash: upper(step.hash) } : step));

    expect(verifyInclusionPath(actions[2], mixedPath, root)).toBe(true);
  });

  it('still rejects an uppercase disclosure whose sibling hash or action was changed', () => {
    const tree = new AgentStateTree(actions);
    const root = upper(tree.getRoot());
    const path = tree.getInclusionPath(2)
      .map((step) => ({ ...step, hash: upper(step.hash) }));
    const tampered = path.map((step, i) =>
      i === 0 ? { ...step, hash: upper(('0x' + 'ff'.repeat(32)) as Hex) } : step);

    expect(verifyInclusionPath(upper(actions[2]), path, root)).toBe(true);
    expect(verifyInclusionPath(upper(actions[2]), tampered, root)).toBe(false);
    expect(verifyInclusionPath(upper(('0x' + 'ee'.repeat(32)) as Hex), path, root)).toBe(false);
  });
});
