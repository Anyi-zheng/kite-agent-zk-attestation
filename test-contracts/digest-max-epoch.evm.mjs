import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodePacked,
  getContract,
  keccak256,
  parseEventLogs,
} from 'viem';

const MAX_EPOCH = 2n ** 256n - 1n;
const AGENT_ID = '0x' + '11'.repeat(32);
const STATE_HASH = '0x' + '22'.repeat(32);
const RECEIPT_HASH = '0x' + '33'.repeat(32);
const PROOF = '0x' + '44'.repeat(32);

test('digest helpers agree with packed off-chain encoding at the uint256 epoch maximum', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private max epoch digest test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const artifact = (file, name) => ({ abi: output.contracts[file][name].abi, bytecode: '0x' + output.contracts[file][name].evm.bytecode.object });
    const deploy = async (code, args = []) => {
      const hash = await wallet.deployContract({ ...code, args, account: owner, gas: 3_000_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi: code.abi, client: { public: publicClient, wallet } });
    };

    const verifier = await deploy(artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier'));
    const registry = await deploy(artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation'), [verifier.address]);
    const expected = keccak256(encodePacked(
      ['bytes32', 'bytes32', 'uint256', 'bytes32'],
      [AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH]
    ));

    await t.test('both digest helpers match the independent packed vector', async () => {
      const digest = await registry.read.computeAttestationDigest([AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH]);
      const legacy = await registry.read.keppetAttestationDigest([AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH]);
      assert.equal(digest.toLowerCase(), expected);
      assert.equal(legacy.toLowerCase(), expected);
    });

    await t.test('anchoring at the maximum epoch emits the independent packed digest', async () => {
      const hash = await registry.write.anchorAttestation(
        [AGENT_ID, STATE_HASH, MAX_EPOCH, RECEIPT_HASH, PROOF], { account: owner, gas: 500_000n });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      const [event] = parseEventLogs({ abi: registry.abi, logs: receipt.logs, eventName: 'AttestationAnchored' });
      assert.equal(event.args.attestationHash.toLowerCase(), expected);
      assert.equal(event.args.computationEpoch, MAX_EPOCH);
    });
  } finally {
    await provider.disconnect();
  }
});
