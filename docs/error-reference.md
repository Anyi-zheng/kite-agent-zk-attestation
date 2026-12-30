# Error and rejection reference

The offline SDK reports problems either by throwing `TypeError`/`RangeError`/`Error`
or, for relay verification, by returning an `AttestationVerificationResult` with
`valid: false` and a `rejectionReason`. Messages include a stable prefix followed
by the offending value or field path, so callers can match on the prefix without
parsing the whole text.

## Relay (`KiteZKAttestationRelay`)

Constructor validation throws before any network configuration is stored:

| Message prefix | Cause |
|---|---|
| `Network config must be an object` | Config is `null`, an array or not an object |
| `Network name must not be empty` | Missing or blank name |
| `Network name must not contain control characters` | ASCII/C1 control characters in the name |
| `Network chain ID must be a positive safe integer` | Non-integer, zero or negative chain ID |
| `Network contract address must be a 20-byte hex address with a valid EIP-55 checksum` | Missing, malformed or mixed-case address without a valid checksum |
| `Network contract address must not be the zero address` | Zero address sentinel |
| `RPC URL must be a string` / `Facilitator URL must be a string` | Endpoint is not a string |
| `... URL must not contain whitespace or control characters` | Whitespace or control characters in an endpoint |
| `... URL must be an absolute HTTP(S) URL` | Relative or unparsable URL |
| `... URL must be an HTTP(S) URL without credentials` | Non-HTTP(S) scheme or embedded username/password |
| `Proof verifier must be a function when provided` | Invalid second constructor argument |

`verifyAttestationProof` never throws for bad proofs; it returns `valid: false`
with one of these `rejectionReason` values:

- `Schema validation failed: ...` — the proof schema rejected the input, or the
  proof fields could not be read. The result uses `zeroHash` sentinels and
  `epoch: 0n`.
- `Epoch rollback or replay detected: current epoch <n> <= registered <n>` — the
  submitted epoch is not strictly greater than the highest accepted epoch.
- `No proof verifier configured` — the relay was constructed without a verifier.
- `Proof verification failed` — the verifier returned anything other than literal
  `true`.
- `Proof verifier unavailable` — the verifier threw or rejected.
- `Epoch cache reset during proof verification` — `forgetAgent` or
  `clearKnownEpochs` ran while verification was in flight.
- `Epoch rollback or replay detected after verification` — another proof advanced
  or replayed the same agent epoch while verification was in flight.

`computeAttestationDigest` and `generateVerifierPublicInputs` throw
`Invalid attestation proof: <issues>` when the proof does not satisfy
`AgentExecutionProofSchema`. Cache helpers (`lastAcceptedEpoch`, `forgetAgent`)
throw `agentId must be a 32-byte hex string` for malformed IDs.

## Pipeline (`BatchAttestationPipeline`)

Constructor and request validation throw:

- `relay must provide a verifyAttestationProof function`
- `request.proofs must be an array of attestation proofs`
- `strictEpochOrdering must be a boolean when provided`
- `stopOnFirstRejection must be a boolean when provided`

Individual proof failures are reported in `summary.rejections`:

- `Strict ordering violation: epoch <n> is not strictly greater than previous batch epoch <n>`
- `Relay verification error: <detail>` — the relay threw or returned a non-object
  result. A missing detail becomes `Unknown error`.
- The relay's `rejectionReason`, or `Unknown validation failure` when a rejected
  result omits one.

## Pruner (`AttestationPrunerDaemon`)

- Constructor: `defaultMaxAgeMs must be a non-negative finite number`,
  `maxRetainedCapacity must be a positive safe integer`.
- `recordAttestation`: `entry must be an object`,
  `agentId must be a hex string (0x...)`, `attestationDigest must be a hex string (0x...)`,
  `epoch must be a positive bigint between 1 and 2^256 - 1`,
  `anchoredTimestamp must be a positive finite number`.
- `prune`/`previewPrune` filter validation: `filter must be an object`,
  `maxAgeMs must be a non-negative finite number`,
  `retentionEpochThreshold must be a non-negative bigint up to 2^256 - 1`,
  `targetAgentIds must be an array of hex strings`,
  `targetAgentIds entries must be hex strings`.
- `getRecordsByAgent`: `agentId must be a hex string (0x...)`.

Filter validation runs before the archive is modified, so a rejected filter
never partially prunes records.

## Retry (`executeWithJitterRetry`)

Validation happens before the operation is invoked:

- `options must be an object`
- `operation must be a function`
- `maxRetries must be a non-negative safe integer`
- `baseDelayMs must be a non-negative finite number`
- `maxDelayMs must be a non-negative finite number`
- `shouldRetry must be a function`
- `signal must be an AbortSignal`

When an `AbortSignal` aborts, the rejection is `signal.reason`, or an
`AbortError` when no reason was supplied.

## Proof JSON

- `serializeAgentExecutionProof` / `deserializeAgentExecutionProof`:
  `Serialized proof must be an object` and
  `computationEpoch must be a canonical positive decimal string`.
  Schema failures are rethrown from `AgentExecutionProofSchema.parse`.
- `deserializeAgentExecutionProof` rejects leading zeros, signs and whitespace in
  the epoch string before converting it to `bigint`.

## Optimizer (`SnarkRecursionOptimizer`)

- Constructor: `recursionThreshold must be a positive safe integer`.
- `evaluateCompression`/`commitProofs`/`foldProofs`:
  `proofs must be an array of AgentExecutionProof`,
  `proofs must not contain empty slots`, `Invalid attestation proof: <issues>`,
  and `Cannot fold an empty proof set` (when folding an empty array).
- `computeBatchCommitment`: `Expected a non-empty array of proof digests`,
  `Expected a 32-byte proof digest`.
