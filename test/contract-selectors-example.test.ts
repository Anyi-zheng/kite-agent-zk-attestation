import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { buildSelectorTable, formatSelectorTable } = require('../examples/contract-selectors.cjs');
const script = fileURLToPath(new URL('../examples/contract-selectors.cjs', import.meta.url));

const ANCHOR_FUNCTION = 'anchorAttestation(bytes32,bytes32,uint256,bytes32,bytes)';
const DIGEST_FUNCTION = 'keppetAttestationDigest(bytes32,bytes32,uint256,bytes32)';
const ATTESTATION_EVENT = 'AttestationAnchored(bytes32,bytes32,bytes32,uint256,address,bytes32)';

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('examples/contract-selectors', () => {
  it('compiles the contracts and derives stable selectors and event topics', async () => {
    const table = await buildSelectorTable();
    const registry = table.KiteAgentZKAttestation;
    expect(registry).toBeDefined();
    expect(table.MockGroth16Verifier).toBeDefined();

    expect(registry.functions).toContainEqual({ signature: ANCHOR_FUNCTION, selector: '0x6f424dee' });
    expect(registry.functions).toContainEqual({ signature: DIGEST_FUNCTION, selector: '0x76fd2924' });
    expect(registry.functions).toContainEqual({ signature: 'setVerifier(address)', selector: '0x5437988d' });
    expect(registry.functions).toContainEqual({ signature: 'owner()', selector: '0x8da5cb5b' });
    expect(registry.events).toContainEqual({
      signature: ATTESTATION_EVENT,
      topic: '0xc89a801bad4c544eb4866bbce05f9c0db181f0b619ac1bf5f2ef4734995a1a4e',
    });
    expect(registry.errors).toContainEqual({ signature: 'InvalidProof()', selector: '0x09bde339' });
    expect(registry.errors).toContainEqual({ signature: 'Unauthorized()', selector: '0x82b42900' });

    const mock = table.MockGroth16Verifier;
    expect(mock.functions).toContainEqual({ signature: 'setShouldPass(bool)', selector: '0x67607372' });
    expect(mock.functions).toContainEqual({ signature: 'verifyProof(bytes,uint256[4])', selector: '0x6bf062b2' });
  });

  it('formats a filtered contract table and rejects unknown names', async () => {
    const table = await buildSelectorTable();
    const formatted = formatSelectorTable(table, 'MockGroth16Verifier');
    expect(formatted).toContain('[MockGroth16Verifier]');
    expect(formatted).not.toContain('[KiteAgentZKAttestation]');
    expect(formatted).toContain(`function verifyProof(bytes,uint256[4]) 0x6bf062b2`);
    expect(() => formatSelectorTable(table, 'MissingContract')).toThrow('Unknown contract');
  });

  it('prints usage, filters by contract name and reports CLI errors with exit codes', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/contract-selectors\.cjs/);
    expect(help.stderr).toBe('');

    const filtered = run(['MockGroth16Verifier']);
    expect(filtered.status).toBe(0);
    expect(filtered.stdout).toContain('[MockGroth16Verifier]');
    expect(filtered.stdout).toContain(`function setShouldPass(bool) 0x67607372`);
    expect(filtered.stdout).not.toContain('[KiteAgentZKAttestation]');

    const unknown = run(['MissingContract']);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('Unknown contract "MissingContract"');

    const bad = run(['--unknown']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/contract-selectors\.cjs/);
  });
});
