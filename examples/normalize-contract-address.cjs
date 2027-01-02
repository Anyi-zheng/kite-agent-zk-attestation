#!/usr/bin/env node
const { getAddress } = require('viem');

const usage = [
  'Usage: node examples/normalize-contract-address.cjs [address | -h | --help]',
  '',
  'Without arguments, prints the EIP-55 checksummed contract addresses from the',
  'bundled Kite Testnet and Mainnet relay configs.',
  'With an address, validates it using the relay config rules and prints the',
  'canonical checksummed address. Invalid addresses exit with code 1.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const {
    KiteZKAttestationRelay,
    KITE_MAINNET_CONFIG,
    KITE_TESTNET_CONFIG,
  } = require('../dist/index.js');

  const normalize = (address) => {
    const snapshot = new KiteZKAttestationRelay({
      ...KITE_TESTNET_CONFIG,
      contractAddress: address,
    }).getNetworkConfig();
    return getAddress(snapshot.contractAddress);
  };

  if (args.length === 0) {
    for (const config of [KITE_TESTNET_CONFIG, KITE_MAINNET_CONFIG]) {
      console.log(`${config.name}: ${normalize(config.contractAddress)}`);
    }
  } else {
    try {
      console.log(normalize(args[0]));
    } catch (error) {
      console.error(`Invalid contract address: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
