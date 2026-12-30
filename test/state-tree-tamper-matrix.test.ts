import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, type MerkleStep } from '../src/state-tree.js';

const leaf = (value: number): Hex => ('0x' + value.toString(16).padStart(64, '0')) as Hex;

function flipNibble(value: Hex): Hex {
  const first = value[2] === '0' ? '1' : '0';
  return `0x${first}${value.slice(3)}` as Hex;
}

function flippedPosition(step: MerkleStep): MerkleStep {
  return { ...step, position: step.position === 'left' ? 'right' : 'left' };
}

describe('state tree tamper rejection matrix', () => {
  it.each(Array.from({ length: 17 }, (_, index) => index + 1))(
    'rejects every single-change tamper for trees with %i actions',
    (size) => {
      const actions = Array.from({ length: size }, (_, index) => leaf(index + 1));
      const tree = new AgentStateTree(actions);
      const root = tree.getRoot();
      const extraStep: MerkleStep = { hash: flipNibble(actions[0]), position: 'left' };

      for (let index = 0; index < actions.length; index++) {
        const action = actions[index];
        const path = tree.getInclusionPath(index);

        expect(verifyInclusionPath(action, path, root)).toBe(true);
        expect(verifyInclusionPath(flipNibble(action), path, root)).toBe(false);
        expect(verifyInclusionPath(action, path, flipNibble(root))).toBe(false);

        if (actions.length > 1) {
          const otherAction = actions[(index + 1) % actions.length];
          expect(verifyInclusionPath(otherAction, path, root)).toBe(false);
        }

        for (let stepIndex = 0; stepIndex < path.length; stepIndex++) {
          const step = path[stepIndex];
          const withHashChanged = path.map((item, i) =>
            i === stepIndex ? { ...item, hash: flipNibble(item.hash) } : item
          );
          const withSideChanged = path.map((item, i) =>
            i === stepIndex ? flippedPosition(item) : item
          );
          const withStepRemoved = path.filter((_, i) => i !== stepIndex);

          expect(verifyInclusionPath(action, withHashChanged, root)).toBe(false);
          expect(verifyInclusionPath(action, withSideChanged, root)).toBe(false);
          expect(verifyInclusionPath(action, withStepRemoved, root)).toBe(false);
        }

        for (let insertAt = 0; insertAt <= path.length; insertAt++) {
          for (const position of ['left', 'right'] as const) {
            const withExtraStep = [
              ...path.slice(0, insertAt),
              { ...extraStep, position },
              ...path.slice(insertAt),
            ];
            expect(verifyInclusionPath(action, withExtraStep, root)).toBe(false);
          }
        }

        if (path.length > 1) {
          const reversed = [...path].reverse();
          expect(reversed).not.toEqual(path);
          expect(verifyInclusionPath(action, reversed, root)).toBe(false);
        }
      }
    }
  );

  it('never verifies a disclosure against the empty tree zero sentinel', () => {
    const zeroRoot = ('0x' + '0'.repeat(64)) as Hex;
    const action = leaf(1);

    expect(verifyInclusionPath(action, [], zeroRoot)).toBe(false);
    expect(verifyInclusionPath(zeroRoot, [], zeroRoot)).toBe(false);
    expect(
      verifyInclusionPath(action, [{ hash: action, position: 'right' }], zeroRoot)
    ).toBe(false);
  });
});
