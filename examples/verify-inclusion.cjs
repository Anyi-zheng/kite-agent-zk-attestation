#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/verify-inclusion.cjs [disclosure.json | -h | --help]',
  '',
  'Without arguments, verifies inclusion paths for a five-action sample tree.',
  'With a JSON file, verifies {"action":"0x...","path":[...],"root":"0x..."}',
  'and exits 1 when the disclosure does not match the trusted root.',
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
    const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
    const tree = new AgentStateTree(actions);
    const root = tree.getRoot();
    for (let index = 0; index < actions.length; index++) {
      if (!verifyInclusionPath(actions[index], tree.getInclusionPath(index), root)) {
        throw new Error(`Sample inclusion path ${index} failed verification`);
      }
    }
    const tampered = verifyInclusionPath(`0x${'66'.repeat(32)}`, tree.getInclusionPath(0), root);
    if (tampered) throw new Error('Tampered sample action unexpectedly verified');
    console.log(`Sample root: ${root}`);
    console.log(`Verified ${actions.length} inclusion paths`);
    console.log('Tampered action rejected');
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
      if (disclosure === null || typeof disclosure !== 'object' || Array.isArray(disclosure)) {
        console.error('Malformed disclosure: expected a JSON object');
        process.exitCode = 2;
      } else {
        const verified = verifyInclusionPath(disclosure.action, disclosure.path, disclosure.root);
        if (verified) {
          console.log('Verified inclusion disclosure');
        } else {
          console.error('Disclosure does not match trusted root');
          process.exitCode = 1;
        }
      }
    }
  }
}
