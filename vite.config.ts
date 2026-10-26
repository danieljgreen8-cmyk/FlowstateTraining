/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH lets the same build run at a domain root ("/") or under a
// sub-path such as GitHub Pages project sites ("/FlowstateTraining/").
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  build: {
    // React + Zod (used to validate every save and backup import) is ~170 KB
    // gzipped as one chunk; it is precached once for offline use, so
    // splitting it would add requests without benefit.
    chunkSizeWarningLimit: 800,
  },
  plugins: [
    react(),
    VitePWA({
      // "prompt": never reload the page under the user mid-workout; the app
      // shows an "Update available" banner instead.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Flowstate Training',
        short_name: 'Flowstate',
        description: 'Structured training tracks with an offline training log. Data stays on this device.',
        lang: 'en-GB',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the full application shell so the app opens with no network.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
