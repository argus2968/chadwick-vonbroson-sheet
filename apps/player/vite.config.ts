import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

// The pictures live once, in the repository's assets folder. In development this app serves them itself;
// behind the host they come from /api/assets/. The app never cares which: it asks its SessionHost for assetBase.
export default defineConfig({
  base: './',
  plugins: [svelte()],
  publicDir: fileURLToPath(new URL('../../assets', import.meta.url)),
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:4173', '/ws': { target: 'ws://127.0.0.1:4173', ws: true } },
  },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200 },
});
