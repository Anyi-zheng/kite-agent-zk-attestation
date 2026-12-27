import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import {
  createPublicClient,
  createWalletClient,
  custom,
  decodeAbiParameters,
  defineChain,
  encodePacked,
  getContract,
  keccak256,
  toHex,
} from 'viem';

test('AttestationAnchored logs keep the indexed topics and data layout indexers rely on', async t => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  assert.deepEqual((output.errors ?? []).filter(e => e.severity === 'error'), []);

  const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337, hardfork: 'shanghai' }, wallet: { deterministic: true } });
  try {
    const chain = defineChain({ id: 1337, name: 'Private event topic test', nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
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
    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const epoch = 1n;

    const hash = await registry.write.anchorAttestation(
      [agentId, stateHash, epoch, receiptHash, proof], { account: owner, gas: 500_000n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');

    const logs = receipt.logs.filter(log => log.address.toLowerCase() === registry.address.toLowerCase());
    assert.equal(logs.length, 1);
    const [log] = logs;

    const expectedDigest = keccak256(toHex(
      'AttestationAnchored(bytes32,bytes32,bytes32,uint256,address,bytes32)'
    ));
    assert.equal(log.topics[0], expectedDigest);
    assert.equal(log.topics.length, 4);
    assert.equal(
      log.topics[1],
      keccak256(encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [agentId, stateHash, epoch, receiptHash]
      ))
    );
    assert.equal(log.topics[2], agentId);
    assert.equal(log.topics[3].toLowerCase(), '0x' + owner.slice(2).toLowerCase().padStart(64, '0'));

    // The three non-indexed fields are the only payload bytes, in declaration order.
    assert.equal((log.data.length - 2) / 2, 96);
    const [dataStateHash, dataEpoch, dataReceiptHash] = decodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'uint256' }, { type: 'bytes32' }],
      log.data
    );
    assert.equal(dataStateHash, stateHash);
    assert.equal(dataEpoch, epoch);
    assert.equal(dataReceiptHash, receiptHash);
  } finally {
    await provider.disconnect();
  }
});
