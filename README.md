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
- **Groth16 / Snark Verifier**: On-chain cryptographic validation of off-chain AI reasoning batches.
- **Monotonic Epoch Sequencer**: Rollback-proof and replay-resistant sequence tracking per Agent ID.
- **x402 Micropayment Linkage**: Cryptographically couples EIP-712 payment authorization receipts with verifiable computation digests.
- **Dual Network Support**: Pre-configured for Kite Testnet (EIP-155: `2368`) and Kite Mainnet (`2366`).

---

## 🏗️ Architecture

![Architecture](assets/architecture.svg)

The attestation flow comprises three decoupled layers:
1. **Autonomous Agent Layer**: Runs complex off-chain multi-turn reasoning, accumulates state digests, and executes micropayments via EIP-712 TransferWithAuthorization (x402).
2. **Attestation Relay Layer**: Normalizes zero-knowledge witness proofs, asserts monotonic epoch increments, formats 4-slot public inputs, and communicates with Kite Chain RPC.
3. **Kite Chain Protocol Layer (EIP-155: 2368/2366)**: Executes EVM pairing curve checks via `IKiteVerifier` and emits `AttestationAnchored` events for real-time telemetry indexing.


---

## 🚀 Quick Start

### Installation

```bash
git clone https://github.com/Anyi-zheng/kite-agent-zk-attestation.git
cd kite-agent-zk-attestation
npm install
```

### Build & Test

```bash
npm run test
npm run build
```

---

## 📜 Smart Contract Interface

Contract deployed on Kite Testnet (`0x89c57532A1553FBe98a008fe3960098f9E7C0572`):

```solidity
function anchorAttestation(
    bytes32 agentId,
    bytes32 stateHash,
    uint256 computationEpoch,
    bytes32 x402ReceiptHash,
    bytes calldata zkProof
) external returns (bytes32 attestationHash);
```

---

## 📄 License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.

## Batch commitment boundary

The optimizer produces versioned hash commitments, not compressed or recursively verified proofs. See [batch-commitment-format.md](docs/batch-commitment-format.md) before migrating stored IDs or using the legacy foldProofs API.

## Previewing archive cleanup

Call `daemon.previewPrune(filter)` on an `AttestationPrunerDaemon` to inspect
the candidate agent IDs, epochs and retained count before calling
`daemon.prune(filter)`. Both use the same retention rules. The preview
leaves the archive intact. A later prune evaluates the current records and
time again, so entries added or aged past the cutoff can change the result.

To save a preview as JSON, build the package and run the local example:

~~~sh
npm run build
node examples/preview-pruning.cjs > preview.json
~~~

The example creates two in-memory entries and previews a cutoff between them.
The report lists one candidate with epoch `"9007199254740993"`. Epochs are
exported as decimal strings so they retain precision beyond JavaScript's safe
integer range. Read one back with `BigInt(report.prunedEpochs[0].epoch)`.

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
