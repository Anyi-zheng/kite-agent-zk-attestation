import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const contract = readFileSync(new URL('../contracts/KiteAgentZKAttestation.sol', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../docs/contract-interface.md', import.meta.url), 'utf8');

const registrySource = contract.slice(contract.indexOf('contract KiteAgentZKAttestation'));
const names = (pattern: RegExp) => [...registrySource.matchAll(pattern)].map(match => match[1]);

describe('contract interface documentation', () => {
  it('documents every public or external registry function', () => {
    const functions = names(/function\s+(\w+)\s*\([^)]*\)\s*(?:external|public)/g);
    expect(functions).toContain('setAgentOperator');
    for (const name of functions) {
      expect(doc, name).toContain(name);
    }
  });

  it('documents every registry event and custom error', () => {
    const events = names(/event\s+(\w+)\s*\(/g);
    expect(events).toContain('AgentOperatorUpdated');
    for (const name of events) {
      expect(doc, name).toContain(name);
    }
    const errors = names(/error\s+(\w+)\s*\(/g);
    for (const name of errors) {
      expect(doc, name).toContain(name);
    }
  });

  it('documents every public state member', () => {
    for (const member of [
      'chainId',
      'owner',
      'pendingOwner',
      'verifier',
      'attestations',
      'agentLatestEpoch',
      'agentOperator',
    ]) {
      expect(doc, member).toContain(member);
    }
  });
});
