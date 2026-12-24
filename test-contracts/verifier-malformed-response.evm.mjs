import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import solc from 'solc';
import ganache from 'ganache';
import { createPublicClient, createWalletClient, custom, defineChain, getContract } from 'viem';

// Test-only verifiers that expose how the registry handles malformed
// `verifyProof` return data. They do not implement any proof system.
const emptyResponseVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
contract EmptyResponseVerifier {
    fallback() external {}
}`;

const shortResponseVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
contract ShortResponseVerifier {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(0, 16)
        }
    }
}`;

const invalidBoolVerifier = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;
contract InvalidBoolVerifier {
    fallback() external {
        assembly {
            mstore(0, 2)
            return(0, 32)
        }
    }
}`;

test('malformed verifier return data reverts anchoring without changing state', async t => {
  const sources = {
    'KiteAgentZKAttestation.sol': {
      content: await fs.readFile(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8'),
    },
    'MockGroth16Verifier.sol': {
      content: await fs.readFile(new URL('../contracts/MockGroth16Verifier.sol', import.meta.url), 'utf8'),
    },
    'EmptyResponseVerifier.sol': { content: emptyResponseVerifier },
    'ShortResponseVerifier.sol': { content: shortResponseVerifier },
    'InvalidBoolVerifier.sol': { content: invalidBoolVerifier },
  };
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
      name: 'Private malformed verifier response test',
      nativeCurrency: { name: 'Test', symbol: 'TEST', decimals: 18 },
      rpcUrls: { default: { http: ['http://127.0.0.1'] } },
    });
    const publicClient = createPublicClient({ chain, transport: custom(provider) });
    const wallet = createWalletClient({ chain, transport: custom(provider) });
    const [owner] = await wallet.getAddresses();
    const deploy = async (file, name, args = []) => {
      const { abi, evm } = output.contracts[file][name];
      const hash = await wallet.deployContract({
        abi,
        bytecode: '0x' + evm.bytecode.object,
        args,
        account: owner,
        gas: 3_000_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      return getContract({ address: receipt.contractAddress, abi, client: { public: publicClient, wallet } });
    };
    const anchorCount = async registry => (await publicClient.getContractEvents({
      address: registry.address,
      abi: registry.abi,
      eventName: 'AttestationAnchored',
      fromBlock: 0n,
    })).length;

    const agentId = '0x' + '11'.repeat(32);
    const stateHash = '0x' + '22'.repeat(32);
    const receiptHash = '0x' + '33'.repeat(32);
    const proof = '0x' + '44'.repeat(32);
    const args = [agentId, stateHash, 1n, receiptHash, proof];

    await t.test('control: a well-formed verifier response still anchors', async () => {
      const mock = await deploy('MockGroth16Verifier.sol', 'MockGroth16Verifier');
      const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [mock.address]);
      await publicClient.waitForTransactionReceipt({
        hash: await registry.write.anchorAttestation(args, { account: owner, gas: 500_000n }),
      });
      assert.equal(await registry.read.agentLatestEpoch([agentId]), 1n);
      assert.equal(await anchorCount(registry), 1);
    });

    for (const [contractName, file] of [
      ['EmptyResponseVerifier', 'EmptyResponseVerifier.sol'],
      ['ShortResponseVerifier', 'ShortResponseVerifier.sol'],
      ['InvalidBoolVerifier', 'InvalidBoolVerifier.sol'],
    ]) {
      await t.test(`${contractName} reverts the anchor and leaves epoch and events unchanged`, async () => {
        const malformed = await deploy(file, contractName);
        const registry = await deploy('KiteAgentZKAttestation.sol', 'KiteAgentZKAttestation', [malformed.address]);
        const code = await publicClient.getCode({ address: malformed.address });
        assert.ok(code && code !== '0x', 'malformed test verifier must have code');

        await assert.rejects(registry.simulate.anchorAttestation(args, { account: owner }));
        assert.equal(await registry.read.agentLatestEpoch([agentId]), 0n);
        assert.equal(await anchorCount(registry), 0);
        assert.equal(await registry.read.owner(), owner);
      });
    }
  } finally {
    await provider.disconnect();
  }
});
