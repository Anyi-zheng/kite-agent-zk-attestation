# Kite Agent ZK Attestation Protocol

![Banner](assets/banner.svg)

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6.svg?logo=typescript)](https://www.typescriptlang.org/)
[![Network](https://img.shields.io/badge/Network-Kite%20Chain%20(2368%20%2F%202366)-0284c7)](https://gokite.ai)
[![Protocol](https://img.shields.io/badge/Protocol-x402%20Micropayments-10b981)](https://gokite.ai)

> **Zero-Knowledge verifiable off-chain agent state attestation protocol & x402 payment proof relayer on Kite Chain.**

---

## 🌟 Overview

Autonomous AI Agents operating in decentralized swarms require verifiable execution integrity without exposing proprietary weights, prompts, or sensitive internal state data.

**`kite-agent-zk-attestation`** provides:
- **Verifier Interface**: Anchoring invokes a configured `IKiteVerifier` contract; no circuit, proving key, or production verifier is bundled (see [proof-verifier.md](docs/proof-verifier.md)).
- **Monotonic Epoch Sequencer**: Rollback-proof and replay-resistant sequence tracking per Agent ID.
- **x402 Micropayment Linkage**: Binds an x402 payment receipt hash into the attestation digest together with agent state and epoch.
- **Dual Network Support**: Pre-configured for Kite Testnet (EIP-155: `2368`) and Kite Mainnet (`2366`).

---

## 🏗️ Architecture

![Architecture](assets/architecture.svg)

The attestation flow comprises three decoupled layers:
1. **Autonomous Agent Layer**: Runs complex off-chain multi-turn reasoning, accumulates state digests, and executes micropayments via EIP-712 TransferWithAuthorization (x402).
2. **Attestation Relay Layer**: Normalizes zero-knowledge witness proofs, asserts monotonic epoch increments, and formats 4-slot public inputs. Verification is local and does not submit a transaction; anchoring on Kite Chain is a separate caller step (see [proof-verifier.md](docs/proof-verifier.md)).
3. **Kite Chain Protocol Layer (EIP-155: 2368/2366)**: Executes EVM pairing curve checks via `IKiteVerifier` and emits `AttestationAnchored` events for real-time telemetry indexing.


---

## 🚀 Quick Start

### Installation

```bash
git clone https://github.com/Anyi-zheng/kite-agent-zk-attestation.git
cd kite-agent-zk-attestation
npm ci
```

### Build & Test

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

To verify the package a consumer receives, run `npm run test:package` after
`npm ci`. The check packs a clean copy without `dist/`, installs the tarball
offline with install scripts disabled, then compiles and runs a TypeScript
consumer. It uses the locked dependencies in npm's cache and leaves your
existing build untouched.

The package includes the compiled SDK, source, contracts, docs, assets and
examples. Keep local reports at the repository root, outside these directories.
The package check verifies that a root `preview.json` and `.env.local` stay local.

The lint command uses the project's local ESLint and the recommended JavaScript
and TypeScript rules for `src/**/*.ts`, with warnings treated as failures.
Development checks require Node.js 20.19+ (20.x), 22.13+ (22.x), or 24+ for
the supported ESLint 10 toolchain. This does not change the SDK's runtime API.
Intentionally unused compatibility parameters must start with `_`; other
unused arguments and variables remain errors. The test suite checks valid
TypeScript, unused variables/arguments, explicit `any`, and that compatibility
convention against the actual configuration.

The lockfile marks Ganache's bundled Darwin-only `fsevents` watcher optional,
matching its parent's optional dependency. This permits locked installation on
Windows and Linux without switching to floating dependency resolution; existing
package versions and integrity values are preserved.
Preserve this optional marker when regenerating the bundled dependency metadata.

---

## 📜 Smart Contract Interface

Contract deployed on Kite Testnet (`0x89c57532A1553FBe98a008fe3960098f9E7C0572`) and Kite Mainnet (`0x2A1553fbe98a008fe3960098f9e7c057289C5753`).
See [contract-interface.md](docs/contract-interface.md) for the full function,
error and event reference.

```solidity
function anchorAttestation(
    bytes32 agentId,
    bytes32 stateHash,
    uint256 computationEpoch,
    bytes32 x402ReceiptHash,
    bytes calldata zkProof
) external returns (bytes32 attestationHash);
```

`attestationHash` is `keccak256(abi.encodePacked(agentId, stateHash, computationEpoch, x402ReceiptHash))`.
The TypeScript relay's `computeAttestationDigest` uses the same packed encoding, so an off-chain
digest can be compared with the on-chain ID directly.

---

## 📄 License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.

## Batch commitment boundary

The optimizer produces versioned hash commitments, not compressed or recursively verified proofs. See [batch-commitment-format.md](docs/batch-commitment-format.md) before migrating stored IDs or using the legacy foldProofs API.

## Retry error propagation example

`executeWithJitterRetry` rethrows the exact value thrown by the operation once
retries are exhausted, or as soon as `shouldRetry` returns something other than
`true`. It never wraps primitive values or replaces the thrown object. See
[retry-error-propagation.md](docs/retry-error-propagation.md) for the full rules.

To see this locally, build the package and run:

~~~sh
npm run build
node examples/retry-error-propagation.cjs
~~~

The example throws a plain object until the retry budget is spent and then
throws a string that `shouldRetry` stops after the second attempt. It prints
the attempt counts and the rethrown values, and exits with code 2 on any
unexpected argument. Use `-h` or `--help` alone to see usage.

## Previewing archive cleanup

Call `daemon.previewPrune(filter)` on an `AttestationPrunerDaemon` to inspect
the candidate agent IDs, epochs and retained count before calling
`daemon.prune(filter)`. Both use the same retention rules. The preview
leaves the archive intact. A later prune evaluates the current records and
time again, so entries added or aged past the cutoff can change the result.
The preview report is only a snapshot: it does not update as records arrive
or time passes, and retaining an entry in a preview does not protect it from
a later prune.

To save a preview as JSON, build the package and run the local example:

~~~sh
npm run build
node examples/preview-pruning.cjs preview.json
~~~

The example writes UTF-8 JSON to one output path, replacing any existing file.
Quote paths containing spaces, such as `"monthly preview.json"`. For a filename
that starts with a dash, use a relative path such as `./-preview.json`.
Omit the path to print the same JSON to stdout.

Use `-h` or `--help` alone to see usage, even before building the package.
Unknown options, an empty path or extra arguments exit with code 2 without
writing a file.

The example creates two in-memory entries and previews a cutoff between them.
The report lists one candidate with epoch `"9007199254740993"`. Epochs are
exported as decimal strings so they retain precision beyond JavaScript's safe
integer range. Read one back with `BigInt(report.prunedEpochs[0].epoch)`.

See [archive-retention.md](docs/archive-retention.md) for the recording,
capacity eviction, and pruning filter rules.

## Epoch cache resets

`forgetAgent(agentId)` clears that agent's accepted epoch and invalidates its
pending local verifications. Its boolean still reports whether an accepted
cache entry was removed, so it may return `false` while invalidating a pending
first proof. Other agents continue normally. `clearKnownEpochs()` applies the
same invalidation to every agent.

A successful verifier response that finishes after its cache reset is rejected
with `Epoch cache reset during proof verification` and cannot restore old
state or interfere with replacement work. Fresh proofs may establish a new
epoch sequence after a reset. These methods only affect local acceptance;
they do not cancel verifier calls or revert any external/on-chain activity.
Normal replay/monotonicity checks and verifier failures remain unchanged.

```