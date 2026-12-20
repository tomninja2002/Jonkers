import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'node:path';

// Served from https://tomninja2002.github.io/Jonkers/
export default defineConfig({
  base: '/Jonkers/',
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), auth: resolve(__dirname, 'auth.html') },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Jonkers',
        short_name: 'Jonkers',
        description: 'Daily discipline: routines, food, journal and progress.',
        theme_color: '#0a0e15',
        background_color: '#0a0e15',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/Jonkers/',
        scope: '/Jonkers/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallbackDenylist: [/auth\.html/],
      },
    }),
  ],
});
