import { expect, test, type Page } from '@playwright/test';
import { addGeminiKey, finishOnboarding, mockLive } from './helpers';

/**
 * Faux Gemini pour le journal : liste des modèles, analyse des notes (réponse JSON construite à
 * partir du texte reçu, comme le ferait le modèle) et transcription des audios gardés hors ligne.
 */
async function mockJournalAI(page: Page, opts: { transcript?: string } = {}) {
  const calls = { analyse: 0, transcribe: 0, transcribeMime: '' };
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/models?')) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          models: ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-transcribe'].map((m) => ({
            name: `models/${m}`,
            supportedGenerationMethods: ['generateContent'],
          })),
        }),
      });
      return;
    }
    const body = route.request().postDataJSON() as {
      contents: Array<{ parts: Array<{ text?: string; inlineData?: { mimeType: string } }> }>;
      generationConfig?: { responseJsonSchema?: unknown };
    };
    const reply = (text: string) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }),
      });
    if (url.includes('gemini-3.5-transcribe:generateContent')) {
      calls.transcribe += 1;
      calls.transcribeMime = body.contents[0]?.parts[0]?.inlineData?.mimeType ?? '';
      await reply(opts.transcript ?? '');
      return;
    }
    if (body.generationConfig?.responseJsonSchema) {
      calls.analyse += 1;
      const prompt = body.contents[0]?.parts[0]?.text ?? '';
      const note = /"""\n([\s\S]*)\n"""/.exec(prompt)?.[1] ?? '';
      await reply(JSON.stringify(fakeAnalysis(note)));
      return;
    }
    await reply('prêt');
  });
  return calls;
}

function fakeAnalysis(text: string) {
  const sentences = text.match(/[^.!?\n]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const sujet = (s: string) =>
    /servic/i.test(s) ? 'service' : /contre|bloc/i.test(s) ? 'contre' : /récep|manchette|passe/i.test(s) ? 'reception' : 'autre';
  return {
    resume: 'Tu as fait le point sur ta séance.',
    segments: sentences.map((s) => ({
      citation: s,
      etiquette: s.includes('?')
        ? 'question'
        : /coach|dit/i.test(s)
          ? 'conseil'
          : /bien|bonne|réussi/i.test(s)
            ? 'positif'
            : 'a-travailler',
      sujet: sujet(s),
      locuteur: /coach/i.test(s) ? 'coach' : 'moi',
    })),
  };
}

async function openJournal(page: Page) {
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Journal', level: 1 })).toBeVisible();
}

test('note écrite : gardée, analysée, étiquette corrigée, question résolue, filtres et recherche', async ({ page }) => {
  const ai = await mockJournalAI(page);
  await finishOnboarding(page);
  await addGeminiKey(page);
  await openJournal(page);
  await expect(page.getByText('Ton journal est vide')).toBeVisible();

  await page.getByRole('link', { name: 'Écrire une note' }).click();
  await expect(page.getByRole('heading', { name: 'Note rapide', level: 1 })).toBeVisible();
  await page.getByTestId('editeur-dictee').click();
  await page.keyboard.type(
    'Mes services passaient bien. Le coach m’a dit de monter les mains au contre. Est-ce que je dois reculer en réception ?',
  );
  await page.getByText('Contexte (facultatif)').click();
  await page.getByRole('button', { name: 'Entraînement' }).click();
  await page.getByRole('radio', { name: 'Énergie 4 sur 5' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  // Détail : texte gardé, analyse arrivée toute seule, avec la phrase d'origine.
  await expect(page.getByTestId('texte-note')).toContainText('Mes services passaient bien.');
  const morceaux = page.getByTestId('morceau');
  await expect(morceaux).toHaveCount(3);
  await expect(page.getByTestId('resume-note')).toHaveText('Tu as fait le point sur ta séance.');
  await expect(morceaux.nth(1)).toContainText('« Le coach m’a dit de monter les mains au contre. »');
  await expect(morceaux.nth(1).getByLabel('Qui parle')).toHaveValue('coach');
  await expect(morceaux.first().getByLabel('Étiquette')).toHaveValue('positif');
  await morceaux.first().getByLabel('Étiquette').selectOption('a-travailler');
  await expect(page.getByText(/Tu as retouché cette analyse/)).toBeVisible();
  expect(ai.analyse).toBe(1);

  // Fil : carte avec étiquettes colorées, compteurs.
  await page.getByRole('link', { name: 'Retour' }).click();
  const card = page.getByTestId('carte-note');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Entraînement');
  await expect(card).toContainText('Analysée');
  await expect(card).toContainText('À travailler · Service');
  await expect(card).toContainText('Conseil · Contre');
  await expect(page.getByText('1 note · 1 question ouverte')).toBeVisible();

  // Filtres par étiquette.
  await page.getByRole('button', { name: 'Positif' }).click();
  await expect(page.getByText('Aucune note ne correspond.')).toBeVisible();
  await page.getByRole('button', { name: 'Conseils' }).click();
  await expect(card).toHaveCount(1);

  // Mes questions : la question reste jusqu'à ce qu'on la marque résolue.
  await page.getByRole('button', { name: 'Questions (1)' }).click();
  await expect(page.getByTestId('question')).toContainText('Est-ce que je dois reculer en réception ?');
  await page.getByRole('button', { name: 'Résolue' }).click();
  await expect(page.getByText(/Aucune question ouverte/)).toBeVisible();
  await expect(page.getByText('1 note · 0 question ouverte')).toBeVisible();

  // Recherche avec les mots du volley.
  await page.getByRole('button', { name: 'Tout', exact: true }).click();
  const search = page.getByLabel('Chercher dans le journal');
  await search.fill('tout ce qu’on m’a dit sur mon bloc');
  await expect(card).toHaveCount(1);
  await search.fill('smash');
  await expect(page.getByText('Aucune note ne correspond.')).toBeVisible();
  await page.getByRole('button', { name: 'Tout afficher' }).click();
  await expect(card).toHaveCount(1);
});

test('hors ligne : la note vocale est gardée, puis transcrite et analysée au retour du réseau', async ({ page, context }) => {
  const ai = await mockJournalAI(page, { transcript: 'Ma réception était bonne ce soir.' });
  await finishOnboarding(page);
  await addGeminiKey(page);
  await openJournal(page);

  await context.setOffline(true);
  await page.getByRole('link', { name: 'Note vocale rapide' }).click();
  await expect(page.getByTestId('etat-dictee')).toContainText('Enregistrement');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Arrêter le micro' }).click();
  await expect(page.getByText(/Audio gardé/)).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByText(/Transcription de l’audio en attente\. Hors ligne/)).toBeVisible();
  await expect(page.getByTestId('audio-note')).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByText('Hors ligne : 1 note vocale attend le réseau pour être transcrite.')).toBeVisible();
  const card = page.getByTestId('carte-note');
  await expect(card).toContainText('En attente');

  await context.setOffline(false);
  await expect(card).toContainText('Ma réception était bonne ce soir.', { timeout: 20_000 });
  await expect(card).toContainText('Analysée');
  await expect(card).toContainText('Positif · Réception');
  expect(ai.transcribe).toBe(1);
  expect(ai.transcribeMime).toMatch(/^audio\/(webm|ogg|m4a)$/);
});

test('dictée en direct dans le journal : le texte s’écrit, l’audio d’origine est gardé', async ({ page }) => {
  await mockJournalAI(page);
  const live = await mockLive(page);
  await finishOnboarding(page);
  await addGeminiKey(page);
  await openJournal(page);

  await page.getByRole('link', { name: 'Note vocale rapide' }).click();
  await expect(page.getByTestId('etat-dictee')).toContainText('Je t’écoute');
  await expect.poll(() => live.state.audio).toBeGreaterThan(2);
  live.say({ inputTranscription: { text: 'Bonne séance, mes services passaient bien.' } });
  live.say({ turnComplete: true });
  await expect(page.getByTestId('editeur-dictee')).toHaveText('Bonne séance, mes services passaient bien.');
  await page.getByRole('button', { name: 'Arrêter le micro' }).click();
  await expect.poll(() => live.state.ended).toBe(true);
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByTestId('texte-note')).toHaveText('Bonne séance, mes services passaient bien.');
  await expect(page.getByTestId('audio-note')).toBeVisible();
  await expect(page.getByTestId('morceau')).toHaveCount(1);
  await expect(page.getByTestId('morceau').getByLabel('Étiquette')).toHaveValue('positif');
});

test('quota de la dictée en direct atteint avant le premier mot : l’audio est gardé et transcrit ensuite', async ({ page }) => {
  const ai = await mockJournalAI(page, { transcript: 'Mon contre était bien placé.' });
  await page.routeWebSocket(/BidiGenerateContent/, (ws) => {
    ws.onMessage(() => setTimeout(() => ws.close({ code: 1011, reason: 'RESOURCE_EXHAUSTED: quota exceeded' }), 800));
  });
  await finishOnboarding(page);
  await addGeminiKey(page);
  await openJournal(page);
  await page.getByRole('link', { name: 'Note vocale rapide' }).click();
  await expect(page.getByText(/L’audio est gardé : il sera transcrit plus tard/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Démarrer le micro' })).toBeEnabled();
  await expect(page.getByText(/Audio gardé/)).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('texte-note')).toHaveText('Mon contre était bien placé.', { timeout: 15_000 });
  await expect(page.getByTestId('morceau')).toHaveCount(1);
  expect(ai.transcribe).toBe(1);
});

test('bilan guidé sans clé IA : trois questions, note gardée, analyse en attente de la clé', async ({ page }) => {
  await finishOnboarding(page);
  await openJournal(page);
  await page.getByRole('link', { name: 'Bilan guidé' }).click();
  await expect(page.getByRole('heading', { name: 'Bilan de séance', level: 1 })).toBeVisible();
  await page.getByTestId('editeur-marche').click();
  await page.keyboard.type('Bonnes passes hautes.');
  await page.getByTestId('editeur-dit').click();
  await page.keyboard.type('Plier les genoux en défense.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByTestId('texte-note')).toHaveText(
    'Ce qui a marché : Bonnes passes hautes.\n\nCe qu’on m’a dit : Plier les genoux en défense.',
  );
  await expect(page.getByText(/Analyse en attente\. Ajoute ta clé IA/)).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByText('1 note attend ta clé IA gratuite pour les étiquettes.')).toBeVisible();
  await expect(page.getByTestId('carte-note')).toContainText('Bilan de séance');
  await expect(page.getByTestId('carte-note')).toContainText('En attente');
});

test('note de match : score, résultat et poste, puis suppression', async ({ page }) => {
  await finishOnboarding(page);
  await openJournal(page);
  await page.getByRole('link', { name: 'Match', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Note de match', level: 1 })).toBeVisible();
  await page.getByLabel('Adversaire').fill('Les Requins');
  await page.getByLabel('Score').fill('25-20, 25-18');
  await page.getByRole('button', { name: 'Victoire' }).click();
  await page.getByLabel('Poste joué').selectOption('passeur');
  await page.getByTestId('editeur-dictee').click();
  await page.keyboard.type('Bonne entente avec les attaquants.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByText('Contre Les Requins · 25-20, 25-18 · Victoire · Poste : Passeur')).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer la note' }).click();
  await page.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(page.getByText('Ton journal est vide')).toBeVisible();
});

test('écrire une note puis vouloir partir : l’app demande avant de tout perdre', async ({ page }) => {
  await finishOnboarding(page);
  await openJournal(page);
  await page.getByRole('link', { name: 'Écrire une note' }).click();
  await page.getByTestId('editeur-dictee').click();
  await page.keyboard.type('Brouillon');
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.getByText('Abandonner cette note ?', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByTestId('editeur-dictee')).toHaveText('Brouillon');
  await page.getByRole('button', { name: 'Retour' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await expect(page.getByText('Ton journal est vide')).toBeVisible();
});
