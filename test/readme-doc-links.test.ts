import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

describe('README verifier documentation', () => {
  it('links every referenced docs page to an existing file', () => {
    const links = [...readme.matchAll(/\]\((docs\/[^)#]+\.md)\)/g)].map(match => match[1]);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(existsSync(new URL(`../${link}`, import.meta.url)), link).toBe(true);
    }
  });

  it('points readers to the local verifier scope instead of claiming a bundled Groth16 verifier', () => {
    expect(readme).toContain('docs/proof-verifier.md');
    expect(readme).not.toContain('Groth16 / Snark Verifier');
  });
});
