#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/proof-json.cjs [proof.json | -h | --help]',
  '',
  'Without arguments, round-trips a sample execution proof with the maximum uint256 epoch.',
  'With a JSON file, validates the serialized proof and prints its canonical JSON form.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { deserializeAgentExecutionProof, serializeAgentExecutionProof } = require('../dist/index.js');

  if (args.length === 0) {
    const sample = {
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch: (2n ** 256n - 1n),
      x402ReceiptHash: '0x' + '33'.repeat(32),
      zkProof: '0xabcdef',
    };
    const serialized = serializeAgentExecutionProof(sample);
    const restored = deserializeAgentExecutionProof(JSON.parse(JSON.stringify(serialized)));
    if (typeof serialized.computationEpoch !== 'string' ||
        restored.computationEpoch !== sample.computationEpoch) {
      throw new Error('Sample proof did not round-trip losslessly');
    }
    console.log(`Sample epoch: ${serialized.computationEpoch}`);
    console.log('Epoch JSON type: string');
    console.log('Round-trip verified');
  } else {
    let saved;
    try {
      saved = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read proof: ${error.message}`);
      process.exitCode = 2;
      saved = undefined;
    }
    if (saved !== undefined) {
      try {
        const canonical = serializeAgentExecutionProof(deserializeAgentExecutionProof(saved));
        console.log(JSON.stringify(canonical, null, 2));
      } catch (error) {
        console.error(`Invalid proof: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
}
