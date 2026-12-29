#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/verify-indexed-inclusion.cjs [disclosure.json | -h | --help]',
  '',
  'Without arguments, verifies indexed inclusion paths for a five-action sample tree.',
  'With a JSON file, verifies {"action":"0x...","path":[...],"root":"0x...","index":0,"leafCount":5}',
  'and exits 1 when the disclosure does not match the trusted root, index or leaf count.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AgentStateTree, verifyInclusionPathAtIndex } = require('../dist/index.js');

  if (args.length === 0) {
    const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
    const tree = new AgentStateTree(actions);
    const root = tree.getRoot();
    const leafCount = tree.getLeafCount();
    for (let index = 0; index < actions.length; index++) {
      const path = tree.getInclusionPath(index);
      if (!verifyInclusionPathAtIndex(actions[index], path, root, index, leafCount)) {
        throw new Error(`Sample indexed inclusion path ${index} failed verification`);
      }
      const wrongIndex = (index + 1) % leafCount;
      if (verifyInclusionPathAtIndex(actions[index], path, root, wrongIndex, leafCount)) {
        throw new Error(`Sample action ${index} unexpectedly verified at wrong index`);
      }
    }
    console.log(`Sample root: ${root}`);
    console.log(`Verified ${actions.length} indexed inclusion paths`);
    console.log('Wrong-index claims rejected');
  } else {
    let disclosure;
    try {
      disclosure = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read disclosure: ${error.message}`);
      process.exitCode = 2;
      disclosure = undefined;
    }
    if (disclosure !== undefined) {
      const verified = verifyInclusionPathAtIndex(
        disclosure?.action,
        disclosure?.path,
        disclosure?.root,
        disclosure?.index,
        disclosure?.leafCount
      );
      if (verified) {
        console.log('Verified indexed inclusion disclosure');
      } else {
        console.error('Indexed disclosure does not match trusted root');
        process.exitCode = 1;
      }
    }
  }
}
