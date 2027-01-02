const { encodeAbiParameters, isAddress, zeroAddress } = require('viem');

const usage = 'Usage: node examples/encode-deployment-args.cjs <verifier-address>';
const [verifierAddress, ...extra] = process.argv.slice(2);

if (extra.length === 0 && (verifierAddress === '-h' || verifierAddress === '--help')) {
  console.log(usage);
} else if (
  extra.length > 0 ||
  verifierAddress === undefined ||
  verifierAddress === '' ||
  verifierAddress.startsWith('-')
) {
  console.error(usage);
  process.exitCode = 2;
} else if (!isAddress(verifierAddress, { strict: true })) {
  console.error('Invalid verifier address: expected a 20-byte hex address with a valid EIP-55 checksum when mixed case');
  process.exitCode = 1;
} else if (verifierAddress.toLowerCase() === zeroAddress) {
  console.error('Invalid verifier address: the registry constructor rejects the zero address');
  process.exitCode = 1;
} else {
  // KiteAgentZKAttestation's constructor takes a single address argument.
  // The output can be appended to the compiled creation bytecode for deployment.
  console.log(encodeAbiParameters([{ name: '_verifier', type: 'address' }], [verifierAddress]));
}
