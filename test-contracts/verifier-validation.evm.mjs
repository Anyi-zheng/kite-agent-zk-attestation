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
  encodeDeployData,
  encodeErrorResult,
  encodeFunctionData,
  getContract,
  zeroAddress,
} from 'viem';

function revertData(error) {
  if (typeof error?.data === 'string') return error.data;
  if (typeof error?.data?.data === 'string') return error.data.data;
  if (typeof error?.cause?.data === 'string') return error.cause.data;
  return undefined;
}

test('verifier configuration rejects code-less addresses with exact InvalidVerifier data', async (t) => {
  const sources = {};
  for (const file of ['KiteAgentZKAttestation.sol', 'MockGroth16Verifier.sol']) {
    sources[file] = { content: await fs.readFile(new URL('../contracts/' + file, import.meta.url), 'utf8') };
  }
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  assert.deepEqual((output.errors ?? []).filter(error => error.severity === 'error'), []);

  const provider = ganache.provider({
    logging: { quiet: true },
    chain: { chainId: 1337, hardfork: 'shanghai' },
    wallet: { deterministic: true },
  });
  try {
    const chain = defineChain({
      id: 1337,
      name: 'Private verifier validation test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner, other] = await wallet.getAddresses();
    const artifact = (file, name) => ({
      abi: output.contracts[file][name].abi,
      bytecode: '0x' + output.contracts[file][name].evm.bytecode.object,
    });
    const registryArtifact = artifact('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation');
    const mockArtifact = artifact('MockGroth16Verifier.sol', 'MockGroth16Verifier');
    const invalidVerifierError = address => encodeErrorResult({
      abi: registryArtifact.abi,
      errorName: 'InvalidVerifier',
      args: [address],
    });

    async function callAndExpectRevert(request) {
      let error;
      try {
        await provider.request({ method: 'eth_call', params: [request, 'latest'] });
      } catch (caught) {
        error = caught;
      }
      assert.ok(error, 'expected call to revert');
      return error;
    }

    await t.test('constructor rejects zero address and an EOA with the offending address', async () => {
      for (const verifier of [zeroAddress, other]) {
        const error = await callAndExpectRevert({
          from: owner,
          data: encodeDeployData({ ...registryArtifact, args: [verifier] }),
        });
        assert.equal(revertData(error), invalidVerifierError(verifier));
      }
    });

    const mock = await (async () => {
      const hash = await wallet.deployContract({
        ...mockArtifact,
        args: [],
        account: owner,
        gas: 3_000_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({
        address: receipt.contractAddress,
        abi: mockArtifact.abi,
        client: { public: publicClient, wallet },
      });
    })();

    const hash = await wallet.deployContract({
      ...registryArtifact,
      args: [mock.address],
      account: owner,
      gas: 3_000_000n,
    });
    const deployReceipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(deployReceipt.status, 'success');
    const registry = getContract({
      address: deployReceipt.contractAddress,
      abi: registryArtifact.abi,
      client: { public: publicClient, wallet },
    });

    await t.test('setVerifier rejects zero address and an EOA without updating verifier or events', async () => {
      const beforeVerifier = await registry.read.verifier();
      const beforeEvents = await publicClient.getContractEvents({
        address: registry.address,
        abi: registryArtifact.abi,
        fromBlock: 0n,
      });

      for (const verifier of [zeroAddress, other]) {
        const error = await callAndExpectRevert({
          from: owner,
          to: registry.address,
          data: encodeFunctionData({
            abi: registryArtifact.abi,
            functionName: 'setVerifier',
            args: [verifier],
          }),
        });
        assert.equal(revertData(error), invalidVerifierError(verifier));
      }

      assert.equal((await registry.read.verifier()).toLowerCase(), beforeVerifier.toLowerCase());
      const afterEvents = await publicClient.getContractEvents({
        address: registry.address,
        abi: registryArtifact.abi,
        fromBlock: 0n,
      });
      assert.equal(afterEvents.length, beforeEvents.length);
    });
  } finally {
    await provider.disconnect();
  }
});
