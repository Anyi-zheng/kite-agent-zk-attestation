# Bundled example CLIs

The `examples/` directory contains small CommonJS scripts that exercise the
local SDK and the on-chain registry. All of them are shipped in the published
package (`package.json` `files`) and perform no writes to chain state.

Run them from the repository root after `npm ci` and `npm run build`; the
scripts that load `../dist/index.js` require the build output. Use `-h` or
`--help` where the usage below lists it to print usage without touching files
or RPC endpoints.

| Script | Network access | Purpose |
| --- | --- | --- |
| `examples/preview-pruning.cjs` | None | Preview archive pruning and optionally save the JSON report |
| `examples/verify-inclusion.cjs` | None | Verify a single state-tree inclusion disclosure |
| `examples/inspect-testnet.cjs` | Read-only RPC | Inspect the deployed registry on Kite Testnet or Mainnet |
| `examples/check-batch-receipt.cjs` | None | Check that a proof belongs at an index in an ordered batch commitment |

## Preview pruning

```text
Usage: node examples/preview-pruning.cjs [output-path | -h | --help]
```

Without a path, prints the preview report for two sample entries to stdout.
With an output path, writes the same UTF-8 JSON followed by a newline,
replacing an existing file. Epochs are serialized as decimal strings so values
beyond `Number.MAX_SAFE_INTEGER` survive JSON output.

Unknown options, an empty path and extra arguments exit with code 2 without
writing a file. A filename starting with `-` must be passed as a relative path
such as `./-preview.json`.

## Verify inclusion

```text
Usage: node examples/verify-inclusion.cjs [disclosure.json | -h | --help]
```

Without a file, builds a five-action sample tree, verifies every sample path,
rejects a tampered action and prints the root. With a JSON file, expects
`{"action":"0x...","path":[...],"root":"0x..."}` and exits 0 when the action
is included under the trusted root, 1 when the disclosure does not match, and
2 when arguments or the JSON file cannot be read. Invalid disclosures never
modify the input file.

## Inspect the registry

```text
Usage: node examples/inspect-testnet.cjs [--network testnet|mainnet] [--agent-id 0x<64 hex>] [--from-block N] [--rpc-url URL]
```

Issues read-only RPC calls and never needs a private key. The default network
is `testnet`; `--network mainnet` selects the mainnet preset and `--rpc-url`
overrides the endpoint for that run. The report includes the contract address,
latest block, deployment status, owner, pending owner, verifier and chain ID.
`--agent-id` adds that agent's latest anchored epoch. `--from-block` includes
`AttestationAnchored` events up to the latest block, optionally filtered by
`--agent-id`; the queried range is limited to 10,000 blocks. Invalid flags,
RPC failures or an out-of-range block span exit non-zero.

## Check a batch receipt

```text
Usage: node examples/check-batch-receipt.cjs [receipt.json trusted-commitment]
```

Without arguments, checks a built-in sample receipt and demonstrates that a
wrong index or reordered digest list fails. With a receipt file and a 32-byte
trusted commitment, the script recomputes the ordered v1 commitment and the
proof item digest, then exits 0 on a match, 1 on a mismatch or malformed
receipt, and 2 for the wrong number of arguments.
