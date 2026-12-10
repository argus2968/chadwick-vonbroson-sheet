import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [svelte()],
  resolve: { alias: { '@chadwick/core': path.resolve(here, 'engine-core/index.ts') } },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000, assetsInlineLimit: 0, sourcemap: false },
  server: { host: '127.0.0.1', port: 4187 },
  preview: { host: '127.0.0.1', port: 4188 },
});
