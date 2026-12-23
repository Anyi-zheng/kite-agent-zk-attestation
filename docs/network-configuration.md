# Network configuration

The package ships two frozen `KiteNetworkConfig` objects for Kite Chain:

| Network | `chainId` | `rpcUrl` | `contractAddress` | `facilitatorUrl` |
|---|---|---|---|---|
| Kite Testnet | `2368` | `https://rpc-testnet.gokite.ai` | `0x89c57532A1553FBe98a008fe3960098f9E7C0572` | `https://facilitator-testnet.gokite.ai` |
| Kite Mainnet | `2366` | `https://rpc.gokite.ai` | `0x2A1553fbe98a008fe3960098f9e7c057289C5753` | `https://facilitator.gokite.ai` |

`KITE_TESTNET_CONFIG` is the default when constructing `KiteZKAttestationRelay`.
Both shipped objects are frozen so a caller cannot mutate a shared default. The
relay snapshots the supplied config at construction, and `getNetworkConfig()`
returns a fresh copy that callers may edit without retargeting the relay.

## Validation

A relay config is rejected unless all of these hold:

- `name` is a non-empty string after trimming and must not contain control
  characters (U+0000–U+001F or U+007F–U+009F).
- `chainId` is a positive safe integer.
- `contractAddress` is a valid 20-byte address in strict EIP-55 form and is not
  the zero address. All-lowercase and all-uppercase addresses are accepted, while
  mixed-case addresses must carry a valid checksum.
- `rpcUrl` and `facilitatorUrl` are absolute `http:` or `https:` URLs that do not
  contain embedded credentials and must not contain whitespace or control
  characters.

Tests in `test/network-config*.test.ts` exercise these validation rules, and
`test/network-config-docs.test.ts` keeps the values in this table aligned with
the shipped defaults.
