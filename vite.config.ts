import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');

  if (
    mode === 'firebase' &&
    (!env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_PROJECT_ID || !env.VITE_FIREBASE_APP_ID)
  ) {
    throw new Error(
      'Missing VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, or VITE_FIREBASE_APP_ID. Populate .env.firebase.local before building for Firebase Hosting.'
    );
  }

  const rawBase = env.VITE_BASE_PATH || (mode === 'firebase' ? '/' : '/fitness-tracker-dashboard/');
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base: basePath,
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('/node_modules/')) return;
            if (/\/(react|react-dom|scheduler)\//.test(id)) return 'react';
            // Firestore and its regular expression engine exceed the chunk budget together.
            if (id.includes('/re2js/')) return 're2js';
            if (id.includes('/@firebase/firestore/')) return 'firestore';
            if (id.includes('/@firebase/')) return 'firebase';
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: "Dan's Fitness — Training Dashboard",
          short_name: "Dan's Fitness",
          description: '12-Week Hybrid Strength & Conditioning Dashboard',
          theme_color: '#101b2a',
          background_color: '#101b2a',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
      }),
    ],
  };
});
