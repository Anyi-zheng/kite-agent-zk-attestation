#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/restore-state-tree.cjs [snapshot.json | -h | --help]',
  '',
  'Without arguments, builds a sample tree, restores it from its leaf snapshot,',
  'and verifies that appending to the restored copy leaves the original intact.',
  'With a JSON array of 32-byte action digests, restores the tree and verifies',
  'every inclusion path against the restored root.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');

  if (args.length === 0) {
    const actions = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}`);
    const original = new AgentStateTree(actions);
    const originalRoot = original.getRoot();
    const snapshot = JSON.parse(JSON.stringify(original.getLeaves()));
    const restored = new AgentStateTree(snapshot);
    if (restored.getRoot() !== originalRoot) {
      throw new Error('Restored tree root does not match the snapshot root');
    }
    for (let index = 0; index < actions.length; index++) {
      if (!verifyInclusionPath(actions[index], restored.getInclusionPath(index), originalRoot)) {
        throw new Error(`Restored inclusion path ${index} failed verification`);
      }
    }
    const appended = `0x${'44'.repeat(32)}`;
    restored.insertActionLeaf(appended);
    if (original.getRoot() !== originalRoot || original.getLeafCount() !== actions.length) {
      throw new Error('Appending to the restored tree changed the original tree');
    }
    if (!verifyInclusionPath(appended, restored.getInclusionPath(actions.length), restored.getRoot())) {
      throw new Error('Appended action path failed verification in the restored tree');
    }
    console.log(`Snapshot root: ${originalRoot}`);
    console.log(`Verified ${actions.length} inclusion paths after restore`);
    console.log('Original tree unchanged after appending to restored copy');
  } else {
    let snapshot;
    try {
      snapshot = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read snapshot: ${error.message}`);
      process.exitCode = 2;
      snapshot = undefined;
    }
    if (snapshot !== undefined) {
      try {
        if (!Array.isArray(snapshot) || snapshot.length === 0) {
          throw new Error('snapshot must be a non-empty JSON array of action digests');
        }
        const tree = new AgentStateTree(snapshot);
        const root = tree.getRoot();
        for (let index = 0; index < snapshot.length; index++) {
          if (!verifyInclusionPath(snapshot[index], tree.getInclusionPath(index), root)) {
            throw new Error(`inclusion path ${index} failed verification`);
          }
        }
        console.log(`Restored root: ${root}`);
        console.log(`Leaf count: ${snapshot.length}`);
        console.log(`Verified ${snapshot.length} inclusion paths`);
      } catch (error) {
        console.error(`Invalid snapshot: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
}
