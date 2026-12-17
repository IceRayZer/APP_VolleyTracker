import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// L'app est publiée sur https://icerayzer.github.io/APP_VolleyTracker/
export const BASE = '/APP_VolleyTracker/';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // La mise à jour ne s'applique qu'avec l'accord de l'utilisateur (bandeau « Nouvelle version »).
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'VolleyTracker',
        short_name: 'Volley',
        description:
          'Ton carnet de bord et ton coach de volley : notes, synthèse et exercices, même hors ligne.',
        lang: 'fr',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#0E1726',
        theme_color: '#0E1726',
        categories: ['sports', 'health', 'education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // json et jpg : les fiches de la base de connaissances (public/base/) et leurs photos,
        // pour que la Bibliothèque marche hors ligne.
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,json,woff2,webmanifest}'],
        // Les vecteurs de sens ne servent qu'en ligne (la question part chez Gemini) : pas de copie hors ligne.
        globIgnores: ['**/*.vec.json'],
        // Un pack de fiches par domaine peut peser quelques Mo (renfo : plus de 1 500 fiches).
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        runtimeCaching: [
          {
            // Photos des exercices de la base complète, laissées sur free-exercise-db (domaine public) :
            // gardées après le premier affichage, pour les revoir hors ligne.
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos-exercices',
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
