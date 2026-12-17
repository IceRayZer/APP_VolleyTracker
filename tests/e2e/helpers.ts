import { expect, type Page, type WebSocketRoute } from '@playwright/test';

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

/** Faux service Gemini Live : la test pousse elle-même les mots, au moment voulu. */
export async function mockLive(page: Page) {
  const state: { server: WebSocketRoute | null; setup: Record<string, unknown> | null; audio: number; ended: boolean } = {
    server: null,
    setup: null,
    audio: 0,
    ended: false,
  };
  await page.routeWebSocket(/BidiGenerateContent/, (ws) => {
    state.server = ws;
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw)) as {
        setup?: Record<string, unknown>;
        realtimeInput?: { audio?: unknown; audioStreamEnd?: boolean };
      };
      if (msg.setup) {
        state.setup = msg.setup;
        ws.send(JSON.stringify({ setupComplete: {} }));
      } else if (msg.realtimeInput?.audio) {
        state.audio += 1;
      } else if (msg.realtimeInput?.audioStreamEnd) {
        state.ended = true;
        ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
      }
    });
  });
  const say = (serverContent: Record<string, unknown>) => state.server?.send(JSON.stringify({ serverContent }));
  return { state, say };
}


/** Enregistre la fausse clé Gemini depuis les réglages (l'API doit être simulée avant). */
export async function addGeminiKey(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill(FAKE_KEY);
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
}
