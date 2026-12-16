import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { FAKE_KEY, finishOnboarding, mockGemini } from './helpers';

/** Faux service Gemini Live : la test pousse elle-même les mots, au moment voulu. */
async function mockLive(page: Page) {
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

async function caretAt(page: Page, where: 'end' | number) {
  await page.evaluate((pos) => {
    const el = document.querySelector('[data-testid="editeur-dictee"]') as HTMLElement;
    el.focus();
    const sel = window.getSelection()!;
    const r = document.createRange();
    if (pos === 'end') {
      r.selectNodeContents(el);
      r.collapse(false);
    } else {
      r.setStart(el.firstChild!, pos);
      r.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(r);
  }, where);
}

test('dictée en direct : le texte s’écrit pendant qu’on parle, se corrige et continue au curseur', async ({ page }) => {
  await mockGemini(page);
  const live = await mockLive(page);
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill(FAKE_KEY);
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Journal' }).click();

  const editor = page.getByTestId('editeur-dictee');
  await page.getByRole('button', { name: 'Démarrer la dictée' }).click();
  await expect(page.getByTestId('etat-dictee')).toContainText('Je t’écoute');
  expect(live.state.setup).toMatchObject({
    model: 'models/gemini-3.5-transcribe-live',
    inputAudioTranscription: { mode: 'SMART', languageCodes: ['fr-FR'] },
  });
  expect((live.state.setup?.inputAudioTranscription as { customVocabulary: string[] }).customVocabulary).toContain('manchette');
  await expect.poll(() => live.state.audio).toBeGreaterThan(2);

  // Mots provisoires, affichés en gris pendant qu'on parle.
  live.say({ interimInputTranscription: { text: 'je rate mes' } });
  await expect(editor.locator('[data-interim]')).toHaveText('je rate mes');
  live.say({ inputTranscription: { text: 'Je rate mes manchettes.' } });
  live.say({ turnComplete: true });
  await expect(editor).toHaveText('Je rate mes manchettes.');

  // Correction à la main, micro toujours ouvert : on efface « manchettes. ».
  await caretAt(page, 'end');
  for (let i = 0; i < 'manchettes.'.length; i++) await page.keyboard.press('Backspace');
  await expect(editor).toHaveText('Je rate mes ');
  live.say({ inputTranscription: { text: 'réceptions.' } });
  live.say({ turnComplete: true });
  await expect(editor).toHaveText('Je rate mes réceptions.');

  // On place le curseur au milieu : la suite s'écrit là.
  await caretAt(page, 'Je rate'.length);
  live.say({ inputTranscription: { text: 'souvent' } });
  live.say({ turnComplete: true });
  await expect(editor).toHaveText('Je rate souvent mes réceptions.');

  // Arrêt, note de l'essai, rapport.
  await page.getByRole('button', { name: 'Arrêter la dictée' }).click();
  await expect.poll(() => live.state.ended).toBe(true);
  await expect(page.getByText('Comment c’était ?')).toBeVisible();
  await page.getByRole('button', { name: 'Essoufflé' }).click();
  await page.getByRole('radio', { name: '4' }).click();
  await page.getByRole('button', { name: 'Enregistrer l’essai' }).click();
  await expect(page.getByText('Résultats du banc d’essai')).toBeVisible();
  await expect(page.getByText(/1 essai · note 4\/5/)).toBeVisible();
});

test('dictée : sans clé Gemini, l’app propose les réglages', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByText('Ajoute ta clé Gemini gratuite pour ce moteur.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer la dictée' })).toBeDisabled();
});

test('dictée : clé refusée par le service en direct, message clair', async ({ page }) => {
  await mockGemini(page);
  await page.routeWebSocket(/BidiGenerateContent/, (ws) => {
    ws.onMessage(() => ws.close({ code: 1008, reason: 'API key not valid. Please pass a valid API key.' }));
  });
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill(FAKE_KEY);
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Journal' }).click();
  await page.getByRole('button', { name: 'Démarrer la dictée' }).click();
  await expect(page.getByText('Ta clé Gemini est refusée pour la dictée en direct.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer la dictée' })).toBeEnabled();
});
