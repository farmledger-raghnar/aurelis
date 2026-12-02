import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Served from https://<user>.github.io/aurelis/ once published,
// and from http://localhost:5173/ while testing on this PC.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/aurelis/' : '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Aurelis',
        short_name: 'Aurelis',
        description: 'Stocks, ETFs and mutual funds across all your brokers, in your own Google Sheet.',
        lang: 'en-IN',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#04231c',
        background_color: '#04231c',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}', '**/*latin*.woff2'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 5173, strictPort: true }, // Google sign-in only allows http://localhost:5173
  preview: { port: 5173, strictPort: true },
}));
