#!/usr/bin/env node
'use strict';

const { readFile } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const solc = require('solc');
const { toEventSelector, toFunctionSelector } = require('viem');

const CONTRACT_FILES = [
  'KiteAgentZKAttestation.sol',
  'MockGroth16Verifier.sol',
];

const usage = [
  'Usage: node examples/contract-selectors.cjs [ContractName | -h | --help]',
  '',
  'Compiles the bundled Solidity contracts and lists their function selectors,',
  'event topics and custom error selectors. Pass a contract name to filter.',
].join('\n');

function signatureOf(item) {
  return `${item.name}(${item.inputs.map(input => input.type).join(',')})`;
}

async function loadSources() {
  const sources = {};
  for (const file of CONTRACT_FILES) {
    sources[file] = {
      content: await readFile(new URL(`../contracts/${file}`, pathToFileURL(__filename)), 'utf8'),
    };
  }
  return sources;
}

async function buildSelectorTable() {
  const sources = await loadSources();
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: {
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi'] } },
    },
  })));
  const errors = (output.errors ?? []).filter(item => item.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`Solidity compilation failed: ${errors.map(item => item.formattedMessage ?? item.message).join('\n')}`);
  }

  const table = {};
  for (const file of CONTRACT_FILES) {
    const contracts = output.contracts?.[file] ?? {};
    for (const [name, contract] of Object.entries(contracts)) {
      const functions = [];
      const events = [];
      const errorsList = [];
      for (const item of contract.abi ?? []) {
        if (item.type === 'function') {
          const signature = signatureOf(item);
          functions.push({ signature, selector: toFunctionSelector(signature) });
        } else if (item.type === 'event') {
          const signature = signatureOf(item);
          events.push({ signature, topic: toEventSelector(signature) });
        } else if (item.type === 'error') {
          const signature = signatureOf(item);
          errorsList.push({ signature, selector: toFunctionSelector(signature) });
        }
      }
      const bySignature = (left, right) => left.signature.localeCompare(right.signature);
      table[name] = {
        functions: functions.sort(bySignature),
        events: events.sort(bySignature),
        errors: errorsList.sort(bySignature),
      };
    }
  }
  return table;
}

function formatSelectorTable(table, filterName) {
  const names = Object.keys(table).sort();
  const selected = filterName === undefined ? names : names.filter(name => name === filterName);
  if (selected.length === 0) {
    throw new Error(`Unknown contract "${filterName}"`);
  }
  const lines = [];
  for (const name of selected) {
    const entry = table[name];
    lines.push(`[${name}]`);
    for (const item of entry.functions) lines.push(`function ${item.signature} ${item.selector}`);
    for (const item of entry.events) lines.push(`event ${item.signature} ${item.topic}`);
    for (const item of entry.errors) lines.push(`error ${item.signature} ${item.selector}`);
  }
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  try {
    const table = await buildSelectorTable();
    console.log(formatSelectorTable(table, args[0]));
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  buildSelectorTable,
  formatSelectorTable,
};
