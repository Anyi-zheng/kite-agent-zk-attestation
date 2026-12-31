#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/diff-state-trees.cjs [before.json after.json | -h | --help]',
  '',
  'Compares two JSON arrays of 32-byte action leaves and prints a positional diff',
  'with both state roots. Without arguments, diffs a small built-in sample pair.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0 && (args.length !== 2 || args.some((arg) => arg.startsWith('-')))) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AgentStateTree } = require('../dist/index.js');

  function loadTree(file) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      throw new Error(`Unable to read ${file}: ${error.message}`);
    }
    if (!Array.isArray(parsed)) {
      throw new Error(`${file} must contain a JSON array of 32-byte hex leaves`);
    }
    const tree = new AgentStateTree(parsed);
    return { tree, leaves: tree.getLeaves().map((leaf) => leaf.toLowerCase()) };
  }

  function diff(before, after) {
    const updated = [];
    const added = [];
    const removed = [];
    const shared = Math.min(before.leaves.length, after.leaves.length);
    for (let i = 0; i < shared; i++) {
      if (before.leaves[i] !== after.leaves[i]) {
        updated.push({ index: i, before: before.leaves[i], after: after.leaves[i] });
      }
    }
    for (let i = shared; i < after.leaves.length; i++) {
      added.push({ index: i, leaf: after.leaves[i] });
    }
    for (let i = shared; i < before.leaves.length; i++) {
      removed.push({ index: i, leaf: before.leaves[i] });
    }
    const beforeRoot = before.tree.getRoot();
    const afterRoot = after.tree.getRoot();
    return {
      beforeRoot,
      afterRoot,
      identical: beforeRoot === afterRoot && updated.length === 0 && added.length === 0 && removed.length === 0,
      updated,
      added,
      removed,
    };
  }

  let report;
  if (args.length === 0) {
    const sample = (bytes) => bytes.map((byte) => `0x${byte.repeat(32)}`);
    const beforeTree = new AgentStateTree(sample(['11', '22', '33']));
    const afterTree = new AgentStateTree(sample(['11', '22', '44', '55']));
    report = diff(
      { tree: beforeTree, leaves: beforeTree.getLeaves().map((leaf) => leaf.toLowerCase()) },
      { tree: afterTree, leaves: afterTree.getLeaves().map((leaf) => leaf.toLowerCase()) },
    );
  } else {
    try {
      const before = loadTree(args[0]);
      const after = loadTree(args[1]);
      report = diff(before, after);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }

  if (report) console.log(JSON.stringify(report, null, 2));
}
