import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// 与现有 lint 命令保持相同源码范围；测试和生成的 dist 由各自的检查命令负责。
export default defineConfig({
  files: ['src/**/*.ts'],
  extends: [js.configs.recommended, tseslint.configs.recommended],
  rules: {
    // 兼容旧 API 而保留的未使用参数须显式加 _ 前缀，其余未使用参数和变量仍报错。
    '@typescript-eslint/no-unused-vars': ['error', { args: 'all', argsIgnorePattern: '^_' }],
  },
});
