import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const linter = new ESLint({ cwd: fileURLToPath(new URL('../', import.meta.url)) });

// 使用内存源码验证真实规则能发现问题，避免在 src 中写入测试用的坏代码。
async function lint(source: string) {
  const results = await linter.lintText(source, { filePath: 'src/lint-probe.ts' });
  expect(results).toHaveLength(1);
  return results[0];
}

describe('configured TypeScript lint entrypoint', () => {
  it('parses and accepts valid TypeScript source', async () => {
    const result = await lint('export const count: number = 1;\n');
    expect(result.messages).toEqual([]);
  });

  it('rejects an unused local variable', async () => {
    const result = await lint('const unusedCount: number = 1;\nexport const count = 2;\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-unused-vars', severity: 2,
    }));
  });

  it('rejects an explicit any', async () => {
    const result = await lint('export function echo(value: any) { return value; }\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-explicit-any', severity: 2,
    }));
  });

  it('preserves deliberately unused compatibility parameters', async () => {
    const result = await lint('export function legacy(_unused = 4) { return 1; }\n');
    expect(result.messages).toEqual([]);
  });

  it('still rejects unused arguments without the explicit prefix', async () => {
    const result = await lint('export function legacy(unused = 4) { return 1; }\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-unused-vars', severity: 2,
    }));
  });
});
