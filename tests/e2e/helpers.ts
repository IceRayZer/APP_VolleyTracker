import { expect, type Page } from '@playwright/test';

/** Termine l'écran d'accueil sans clé IA. */
export async function finishOnboarding(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Bienvenue sur VolleyTracker' })).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await page.getByRole('button', { name: 'Ouvrir l’app' }).click();
  await expect(page.getByRole('heading', { name: 'Coach', level: 1 })).toBeVisible();
}

/** Simule l'API Gemini : liste des modèles et réponse courte. */
export async function mockGemini(page: Page, mode: 'ok' | 'invalid-key' = 'ok'): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const url = route.request().url();
    if (mode === 'invalid-key') {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 400,
            message: 'API key not valid. Please pass a valid API key.',
            status: 'INVALID_ARGUMENT',
            details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
          },
        }),
      });
      return;
    }
    if (url.includes('/models?')) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          models: [
            { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
      });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'prêt' }] }, finishReason: 'STOP' }] }),
    });
  });
}

export const FAKE_KEY = 'AIzaSyFausseCleDeTest0000000000000WXYZ';
