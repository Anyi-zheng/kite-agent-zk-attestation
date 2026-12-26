#!/usr/bin/env node
const usage = [
  'Usage: node examples/append-state-tree.cjs [action-digest | -h | --help]',
  '',
  'Without arguments, appends a fourth sample action to a three-action tree.',
  'The output is JSON with the root before and after the append, the new leaf',
  'count, and whether the old inclusion path still verifies against the new root.',
  'With one 32-byte hex action digest, appends that digest instead.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 1 && !/^0x[0-9a-fA-F]{64}$/.test(args[0])) {
  console.error('Invalid action digest: expected 0x followed by 64 hex characters');
  process.exitCode = 2;
} else {
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');
  const initial = ['11', '22', '33'].map((byte) => `0x${byte.repeat(32)}`);
  const appended = args[0] ?? `0x${'44'.repeat(32)}`;
  const tree = new AgentStateTree(initial);
  const beforeRoot = tree.getRoot();
  const oldPath = tree.getInclusionPath(0);

  tree.insertActionLeaf(appended);
  const afterRoot = tree.getRoot();
  const newPath = tree.getInclusionPath(0);

  console.log(JSON.stringify({
    beforeRoot,
    afterRoot,
    leafCount: tree.getLeafCount(),
    appended,
    oldPathStillValid: verifyInclusionPath(initial[0], oldPath, afterRoot),
    newPathValid: verifyInclusionPath(initial[0], newPath, afterRoot),
  }, null, 2));
}
