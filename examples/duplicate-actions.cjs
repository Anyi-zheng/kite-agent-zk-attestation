#!/usr/bin/env node
const usage = [
  'Usage: node examples/duplicate-actions.cjs [-h | --help]',
  '',
  'Builds a state tree that contains the same action twice and shows that both',
  'occurrences verify against one root through distinct inclusion paths.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');
  const duplicateAction = `0x${'11'.repeat(32)}`;
  const otherAction = `0x${'22'.repeat(32)}`;
  const tree = new AgentStateTree([duplicateAction, duplicateAction, otherAction]);
  const root = tree.getRoot();
  const firstPath = tree.getInclusionPath(0);
  const secondPath = tree.getInclusionPath(1);

  if (!verifyInclusionPath(duplicateAction, firstPath, root)) {
    throw new Error('First duplicate occurrence failed verification');
  }
  if (!verifyInclusionPath(duplicateAction, secondPath, root)) {
    throw new Error('Second duplicate occurrence failed verification');
  }
  if (JSON.stringify(firstPath) === JSON.stringify(secondPath)) {
    throw new Error('Duplicate occurrences unexpectedly share one inclusion path');
  }
  if (new AgentStateTree([duplicateAction]).getRoot() === root) {
    throw new Error('Duplicate action did not change the committed root');
  }

  const formatPath = (path) => path.map((step) => `${step.position}:${step.hash}`).join(' > ');
  console.log(`Duplicate action root: ${root}`);
  console.log(`Occurrence 0 path: ${formatPath(firstPath)}`);
  console.log(`Occurrence 1 path: ${formatPath(secondPath)}`);
  console.log('Verified 2 independent inclusion paths for one duplicate action');
  console.log('Single-occurrence root differs from duplicated root');
}
