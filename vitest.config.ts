import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: rootDir,
  resolve: {
    alias: [
      { find: /^@table\/engine\/contracts$/, replacement: resolve(rootDir, 'packages/engine/src/contracts.ts') },
      { find: /^@table\/engine\/builder$/, replacement: resolve(rootDir, 'packages/engine/src/builder/builderTypes.ts') },
      { find: /^@table\/engine\/export$/, replacement: resolve(rootDir, 'packages/engine/src/export/index.ts') },
      { find: /^@table\/engine\/importers$/, replacement: resolve(rootDir, 'packages/engine/src/importers/importers.ts') },
      { find: /^@table\/engine$/, replacement: resolve(rootDir, 'packages/engine/src/index.ts') },
      { find: /^@table\/compendium\/srd-data$/, replacement: resolve(rootDir, 'packages/compendium/src/srd/data.ts') },
      { find: /^@table\/compendium$/, replacement: resolve(rootDir, 'packages/compendium/src/index.ts') },
      { find: /^@table\/host\/cli$/, replacement: resolve(rootDir, 'packages/host/src/cli.ts') },
      { find: /^@table\/host$/, replacement: resolve(rootDir, 'packages/host/src/index.ts') },
      { find: /^@table\/ai-dm\/stdio$/, replacement: resolve(rootDir, 'packages/ai-dm/src/stdio.ts') },
      { find: /^@table\/ai-dm$/, replacement: resolve(rootDir, 'packages/ai-dm/src/index.ts') },
      { find: /^@table\/stage$/, replacement: resolve(rootDir, 'packages/stage/src/index.ts') },
    ],
  },
  test: {
    environment: 'node',
    testTimeout: 30_000,
    include: [
      'packages/*/tests/**/*.test.ts',
      'packages/*/src/**/*.test.ts',
      'apps/*/tests/**/*.test.ts',
      'apps/*/src/**/*.test.ts',
    ],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'legacy/**',
    ],
  },
});
