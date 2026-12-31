#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-network-config.cjs [config.json | -h | --help]',
  '',
  'Without arguments, validates the shipped Kite Testnet and Mainnet relay configs.',
  'With a JSON file, validates that object with KiteZKAttestationRelay and prints',
  'its normalized name, chain ID and contract address.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { KiteZKAttestationRelay, KITE_MAINNET_CONFIG, KITE_TESTNET_CONFIG } = require('../dist/index.js');

  if (args.length === 0) {
    for (const config of [KITE_TESTNET_CONFIG, KITE_MAINNET_CONFIG]) {
      const snapshot = new KiteZKAttestationRelay(config).getNetworkConfig();
      console.log(`Valid network config: ${snapshot.name} (chainId ${snapshot.chainId}, contract ${snapshot.contractAddress})`);
    }
  } else {
    let candidate;
    try {
      candidate = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read network config: ${error.message}`);
      process.exitCode = 2;
    }
    if (candidate !== undefined) {
      try {
        const snapshot = new KiteZKAttestationRelay(candidate).getNetworkConfig();
        console.log(`Valid network config: ${snapshot.name} (chainId ${snapshot.chainId}, contract ${snapshot.contractAddress})`);
      } catch (error) {
        console.error(`Invalid network config: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
}
