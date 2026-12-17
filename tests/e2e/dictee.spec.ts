import { expect, test, type Page } from '@playwright/test';
import { addGeminiKey, FAKE_KEY, finishOnboarding, mockGemini, mockLive } from './helpers';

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
  await page.getByRole('link', { name: 'Banc d’essai de la dictée' }).click();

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

test('dictée : le service renvoie tout le texte à chaque pause ou boucle, chaque phrase reste écrite une fois', async ({ page }) => {
  await mockGemini(page);
  const live = await mockLive(page);
  await finishOnboarding(page);
  await addGeminiKey(page);
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Journal' }).click();
  await page.getByRole('link', { name: 'Note vocale rapide' }).click();
  await expect(page.getByTestId('etat-dictee')).toContainText('Je t’écoute');
  const s1 = 'Mes services passaient bien.';
  const s2 = 'Le coach m’a dit de monter les mains au contre.';
  live.say({ inputTranscription: { text: s1 } });
  live.say({ interimInputTranscription: { text: `${s1} Le coach m’a` } });
  live.say({ inputTranscription: { text: `${s1} ${s2}` } });
  live.say({ turnComplete: true });
  live.say({ inputTranscription: { text: `${s2} ${s2} Je recule en réception.` } });
  live.say({ turnComplete: true });
  const editeur = page.getByTestId('editeur-dictee');
  await expect(editeur).toHaveText(`${s1} ${s2} Je recule en réception.`);
  await page.getByRole('button', { name: 'Arrêter le micro' }).click();
  await expect(editeur).toHaveText(`${s1} ${s2} Je recule en réception.`);
});

test('dictée : sans clé Gemini, l’app propose les réglages', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByRole('link', { name: 'Banc d’essai de la dictée' }).click();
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
  await page.getByRole('link', { name: 'Banc d’essai de la dictée' }).click();
  await page.getByRole('button', { name: 'Démarrer la dictée' }).click();
  await expect(page.getByText('Ta clé Gemini est refusée pour la dictée en direct.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer la dictée' })).toBeEnabled();
});
