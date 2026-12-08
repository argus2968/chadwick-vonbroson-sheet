import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: rootDir,
  resolve: {
    alias: [
      { find: /^@chadwick\/core\/builder$/, replacement: resolve(rootDir, 'packages/core/src/builder/builderTypes.ts') },
      { find: /^@chadwick\/core\/export$/, replacement: resolve(rootDir, 'packages/core/src/export/index.ts') },
      { find: /^@chadwick\/core\/importers$/, replacement: resolve(rootDir, 'packages/core/src/importers/importers.ts') },
      { find: /^@chadwick\/core\/legacy$/, replacement: resolve(rootDir, 'packages/core/src/legacy/migrate.ts') },
      { find: /^@chadwick\/core\/ui-meta$/, replacement: resolve(rootDir, 'packages/core/src/ui-meta/index.ts') },
      { find: /^@chadwick\/core$/, replacement: resolve(rootDir, 'packages/core/src/index.ts') },
      { find: /^@chadwick\/storage\/sqlite$/, replacement: resolve(rootDir, 'packages/storage/src/sqlite.ts') },
      { find: /^@chadwick\/storage\/indexeddb$/, replacement: resolve(rootDir, 'packages/storage/src/indexeddb.ts') },
      { find: /^@chadwick\/storage$/, replacement: resolve(rootDir, 'packages/storage/src/index.ts') },
      { find: /^@chadwick\/compendium$/, replacement: resolve(rootDir, 'packages/compendium/src/index.ts') },
      { find: /^@chadwick\/graphics$/, replacement: resolve(rootDir, 'packages/graphics/src/index.ts') },
      { find: /^@chadwick\/mcp\/stdio$/, replacement: resolve(rootDir, 'packages/mcp/src/stdio.ts') },
      { find: /^@chadwick\/mcp$/, replacement: resolve(rootDir, 'packages/mcp/src/index.ts') },
      { find: /^@chadwick\/server\/cli$/, replacement: resolve(rootDir, 'packages/server/src/cli.ts') },
      { find: /^@chadwick\/server$/, replacement: resolve(rootDir, 'packages/server/src/index.ts') },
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
      'src/**',
      'tests/**',
      'legacy/**',
    ],
  },
});
