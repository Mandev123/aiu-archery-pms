import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['tezpur-university-logo.jpg'],
      manifest: {
        name: 'AIU-PMS — Archery Championship Admin',
        short_name: 'AIU-PMS',
        description:
          'All India Inter-University Archery Championship Participant Management System — Tezpur University',
        theme_color: '#0F172A',
        background_color: '#F8FAFC',
        display: 'standalone',
        icons: [
          {
            src: '/tezpur-university-logo.jpg',
            sizes: '192x192',
            type: 'image/jpeg',
          },
          {
            src: '/tezpur-university-logo.jpg',
            sizes: '512x512',
            type: 'image/jpeg',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/categories') || url.pathname.startsWith('/api/materials'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'aiu-pms-ref-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 3600 },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@aiu-pms/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
