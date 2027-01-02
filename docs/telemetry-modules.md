# Generated telemetry modules

`src/modules/` ships timestamped `ActiveSessionHeartbeat` modules whose names
follow `active_telemetry_YYYYMMDD_HHMMSS.ts` (compiled to
`dist/modules/active_telemetry_YYYYMMDD_HHMMSS.js` by `npm run build`). They
are not re-exported from the package root; import the file for the snapshot
you want to use directly.

Each module exports:

- `recordActiveSession(): ActiveSessionHeartbeat` (also the default export),
  which returns a fresh sample heartbeat for that snapshot.
- `validateSessionHealth(hb): boolean` in generated modules that carry a
  health validator. Guard with `typeof module.validateSessionHealth ===
  'function'` before calling it: older snapshots may not export one, and the
  validator checks are versioned per module rather than shared globally.

```ts
import {
  recordActiveSession,
  validateSessionHealth,
} from './src/modules/active_telemetry_20261217_145324.js';

const heartbeat = recordActiveSession();
console.log(heartbeat.sessionId, validateSessionHealth(heartbeat));
```

## Heartbeat shape

```ts
interface ActiveSessionHeartbeat {
  sessionId: string; // e.g. "sess-20261217-145324"
  account: string;
  timestamp: string; // ISO-8601 timestamp with offset
  metrics: {
    healthScore: number;
    latencyMs: number;
    activeChannels: number;
  };
}
```

`recordActiveSession()` builds the session id and timestamp from the module's
generation time and computes a randomized sample `latencyMs` (40–99 ms) on
every call. The account, `healthScore` (`99.8`) and `activeChannels` (`4`)
sample values are fixed, so a recorded heartbeat is suitable as a healthy
fixture but is not a real measurement or signature. Treat heartbeats received
from outside as untrusted JSON and validate them before use; session ids,
accounts and timestamps are metadata and are not authenticated by this SDK.

## Health validation contract

For modules that export `validateSessionHealth`, a healthy heartbeat must have
a finite numeric `healthScore` of at least `90` and a positive integer
`activeChannels` (`>= 1`). Values such as `89.999`, `0`, negative, `NaN` or
non-integer channel counts are unhealthy and return `false`. The latest
generated modules also reject non-object payloads and non-finite latency
values by returning `false` instead of throwing; do not rely on older
snapshots having the same defensive checks when accepting untrusted input.

Health validation is a local convenience check only. It does not prove
execution, produce an attestation digest, or replace `KiteZKAttestationRelay`
verification on-chain or off-chain.
