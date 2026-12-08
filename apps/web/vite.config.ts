import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\b/, /^\/ws\b/, /^\/mcp\b/],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5183,
    open: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
      },
      '/ws': {
        target: 'http://127.0.0.1:4173',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 5184,
    open: false,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: true,
  },
});
