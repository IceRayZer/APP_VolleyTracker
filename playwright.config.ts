import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/APP_VolleyTracker/`,
    serviceWorkers: 'allow',
    locale: 'fr-FR',
    // Micro simulé par Chromium, sans demande d'autorisation.
    permissions: ['microphone'],
    launchOptions: {
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    },
  },
  projects: [
    { name: 'telephone', use: { ...devices['Pixel 7'] } },
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'] } },
    // Petit écran d'iPhone (SE, 375 px) et son agent utilisateur, rendus par Chromium : la mise en page
    // et les consignes propres à l'iPhone. Le vrai Safari reste à essayer sur l'appareil (docs/essais-appareils.md).
    {
      name: 'iphone',
      use: { ...devices['iPhone SE (3rd gen)'], browserName: 'chromium' },
      testMatch: /(socle|accessibilite|donnees|synchro|programme|amis)\.spec\.ts/,
    },
  ],
  webServer: {
    // En CI, l'app est déjà construite par l'étape précédente du workflow.
    command: process.env.CI
      ? `npm run preview -- --port ${PORT} --strictPort`
      : `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/APP_VolleyTracker/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
