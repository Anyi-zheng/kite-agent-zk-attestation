import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof, KITE_TESTNET_CONFIG } from '../src/types.js';

const agentA = ('0x' + 'A'.repeat(64)) as Hex;
const agentB = ('0x' + 'b'.repeat(64)) as Hex;
const proof = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  computationEpoch,
  stateHash: ('0x' + '2'.repeat(64)) as Hex,
  x402ReceiptHash: ('0x' + '3'.repeat(64)) as Hex,
  zkProof: '0xdeadbeef',
});

// 只延迟本地验证器返回；真实relay负责摘要、输入验证和缓存，不调用链或真实证明器。
function gate() {
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const pending = new Promise<void>(resolve => { release = resolve; });
  return { entered, release: () => release(), wait: async () => { enter(); await pending; } };
}

describe('epoch cache reset during proof verification', () => {
  it('clear invalidates every pending agent without accepting their late results', async () => {
    const a = gate();
    const b = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
      await (candidate.agentId === agentA ? a : b).wait();
      return true;
    });
    const first = relay.verifyAttestationProof(proof(agentA, 20n));
    const second = relay.verifyAttestationProof(proof(agentB, 30n));
    await Promise.all([a.entered, b.entered]);
    relay.clearKnownEpochs();
    a.release();
    b.release();
    const results = await Promise.all([first, second]);
    expect(results.map(result => result.valid)).toEqual([false, false]);
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.lastAcceptedEpoch(agentB)).toBeNull();
  });

  it('forget targets the normalized agent identity while unrelated verification continues', async () => {
    const a = gate();
    const b = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
      if (candidate.computationEpoch === 20n) await (candidate.agentId === agentA ? a : b).wait();
      return true;
    });
    await relay.verifyAttestationProof(proof(agentA, 10n));
    const first = relay.verifyAttestationProof(proof(agentA, 20n));
    const second = relay.verifyAttestationProof(proof(agentB, 20n));
    await Promise.all([a.entered, b.entered]);
    expect(relay.forgetAgent(agentA.toLowerCase() as Hex)).toBe(true);
    a.release();
    b.release();
    const [retired, unrelated] = await Promise.all([first, second]);
    expect(retired.valid).toBe(false);
    expect(unrelated.valid).toBe(true);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();
    expect(relay.lastAcceptedEpoch(agentB)).toBe(20n);
  });

  it('forget can invalidate a pending first proof while returning false for no cached epoch', async () => {
    const waiting = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async () => {
      await waiting.wait();
      return true;
    });
    const pending = relay.verifyAttestationProof(proof(agentA, 1n));
    await waiting.entered;
    expect(relay.forgetAgent(agentA)).toBe(false);
    waiting.release();
    expect((await pending).valid).toBe(false);
    expect(relay.knownAgentCount()).toBe(0);
  });

  it('an old completion cannot overwrite or invalidate a new pending verification after forget', async () => {
    const old = gate();
    const fresh = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
      if (candidate.computationEpoch === 20n) await old.wait();
      if (candidate.computationEpoch === 1n) await fresh.wait();
      return true;
    });
    await relay.verifyAttestationProof(proof(agentA, 10n));
    const previous = relay.verifyAttestationProof(proof(agentA, 20n));
    await old.entered;
    relay.forgetAgent(agentA);
    const next = relay.verifyAttestationProof(proof(agentA, 1n));
    await fresh.entered;
    old.release();
    const late = await previous;
    fresh.release();
    const replacement = await next;
    expect(late.valid).toBe(false);
    expect(replacement.valid).toBe(true);
    expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);
  });

  it('a verifier that clears the cache synchronously cannot restore its own old result', async () => {
    let relay!: KiteZKAttestationRelay;
    relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      relay.clearKnownEpochs();
      return true;
    });
    expect((await relay.verifyAttestationProof(proof(agentA, 1n))).valid).toBe(false);
    expect(relay.knownAgentCount()).toBe(0);
  });

  for (const failure of ['false', 'throw'] as const) {
    it('preserves verifier ' + failure + ' failures without disturbing replacement work', async () => {
      const old = gate();
      const fresh = gate();
      const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
        if (candidate.computationEpoch === 20n) {
          await old.wait();
          if (failure === 'throw') throw new Error('synthetic verifier outage');
          return false;
        }
        if (candidate.computationEpoch === 1n) await fresh.wait();
        return true;
      });
      const previous = relay.verifyAttestationProof(proof(agentA, 20n));
      await old.entered;
      relay.clearKnownEpochs();
      const next = relay.verifyAttestationProof(proof(agentA, 1n));
      await fresh.entered;
      old.release();
      const failed = await previous;
      fresh.release();
      const replacement = await next;
      expect(failed.valid).toBe(false);
      expect(failed.rejectionReason).toBe(failure === 'throw' ? 'Proof verifier unavailable' : 'Proof verification failed');
      expect(replacement.valid).toBe(true);
      expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);
    });
  }
});
