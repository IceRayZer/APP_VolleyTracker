import { expect, test, type Page } from '@playwright/test';
import { addGeminiKey, finishOnboarding } from './helpers';

/** Faux Gemini : analyse des notes (une phrase = un morceau) et rédaction de la Synthèse. */
async function mockSyntheseAI(page: Page) {
  const appels = { analyse: 0, synthese: 0 };
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/models?')) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ models: ['gemini-3.5-flash', 'gemini-3.1-flash-lite'].map((m) => ({ name: `models/${m}`, supportedGenerationMethods: ['generateContent'] })) }),
      });
      return;
    }
    const body = route.request().postDataJSON() as { contents: Array<{ parts: Array<{ text?: string }> }>; generationConfig?: { responseJsonSchema?: unknown } };
    const reply = (text: string) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }) });
    const prompt = body.contents.at(-1)?.parts[0]?.text ?? '';
    if (!body.generationConfig?.responseJsonSchema) return reply('prêt');
    if (prompt.includes('Voici le journal chiffré')) {
      appels.synthese += 1;
      return reply(
        JSON.stringify({
          priorite: 'Le contre revient sans cesse dans tes notes : commence par le timing du saut.',
          forces: 'Ton service tient bien.',
          aTravailler: '',
          ceQuOnTeDit: '',
          sante: '',
          mental: '',
          semaine: ['Trois notes cette semaine.', 'Le contre reste ta priorité.'],
        }),
      );
    }
    appels.analyse += 1;
    const note = /"""\n([\s\S]*)\n"""/.exec(prompt)?.[1] ?? '';
    const phrases = note.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
    return reply(
      JSON.stringify({
        resume: 'Point sur la séance.',
        segments: phrases.map((p) => ({
          citation: p,
          etiquette: /retard|rate|trop tôt/i.test(p) ? 'negatif' : 'positif',
          sujet: /contre/i.test(p) ? 'contre' : /service/i.test(p) ? 'service' : 'autre',
          locuteur: 'moi',
        })),
      }),
    );
  });
  return appels;
}

async function ecrireNote(page: Page, texte: string) {
  await page.goto('./#/journal/nouvelle/rapide');
  await expect(page.getByRole('heading', { name: 'Note rapide', level: 1 })).toBeVisible();
  await page.getByTestId('editeur-dictee').click();
  await page.keyboard.type(texte);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Point sur la séance.')).toBeVisible();
}

test('sans notes, la Synthèse explique et montre un exemple complet', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('navigation', { name: 'Onglets' }).getByRole('link', { name: 'Synthèse' }).click();
  await expect(page.getByText('Ta Synthèse se remplit avec ton journal')).toBeVisible();
  await page.getByRole('link', { name: 'Voir un exemple' }).click();

  const priorite = page.getByTestId('priorite');
  await expect(priorite).toContainText('Ton contre revient 7 fois en 2 semaines, dont 7 comme une difficulté.');
  await priorite.getByText('Les 5 preuves').click();
  await expect(priorite.getByText('« Travailler le timing du saut au contre. »')).toBeVisible();
  await expect(page.getByTestId('sujet-reception')).toContainText('En progrès');
  await expect(page.getByTestId('ce-quon-te-dit').first()).toContainText('Dit par plusieurs');
  await expect(page.getByTestId('question-ouverte')).toHaveCount(2);
  await expect(page.getByTestId('douleur')).toContainText('Épaule droite'.toLowerCase());
  await page.getByRole('button', { name: 'Voir en tableau' }).click();
  await expect(page.getByRole('table')).toBeVisible();

  await page.getByRole('radio', { name: 'Semaine' }).click();
  await expect(page.getByTestId('recap')).toContainText('Priorité pour la semaine qui vient : contre.');
  await page.getByRole('button', { name: 'Période précédente' }).click();
  await expect(page.getByTestId('periode')).toContainText('Semaine du');

  await page.getByRole('radio', { name: 'Mois' }).click();
  await expect(page.getByTestId('evolution-reception')).toContainText('difficile');
  await expect(page.getByTestId('evolution-reception')).toContainText('réussi');

  await page.getByRole('radio', { name: 'Saison' }).click();
  await expect(page.getByTestId('frise')).toBeVisible();
  await page.getByRole('button', { name: /^Réception, décembre/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Réception' })).toContainText('6 mentions');

  // « Des exercices pour ça » prépare la question au Coach.
  await page.getByRole('radio', { name: 'Maintenant' }).click();
  await page.getByRole('link', { name: 'Des exercices pour ça' }).click();
  await expect(page.getByTestId('question-coach')).toContainText('travailler mon point faible : contre');
});

test('trois notes analysées donnent une Synthèse, mise en mots par l’IA', async ({ page }) => {
  const appels = await mockSyntheseAI(page);
  await finishOnboarding(page);
  await addGeminiKey(page);
  await ecrireNote(page, 'Je saute trop tôt au contre. Mon service passe bien.');
  await ecrireNote(page, 'Encore en retard au contre. Service régulier ce soir.');
  await ecrireNote(page, 'Je rate le timing du contre. Bon service flottant.');

  await page.goto('./#/synthese');
  await expect(page.getByTestId('priorite')).toContainText('Ton contre revient 3 fois en 2 semaines, dont 3 comme une difficulté.');
  await expect(page.getByText('Le contre revient sans cesse dans tes notes : commence par le timing du saut.')).toBeVisible();
  await expect(page.getByText('Ton service tient bien.')).toBeVisible();
  expect(appels.synthese).toBe(1);

  // Une preuve mène à la note d'origine.
  await page.getByTestId('priorite').getByText('Les 3 preuves').click();
  await page.getByTestId('priorite').getByText('« Je rate le timing du contre. »').click();
  await expect(page).toHaveURL(/#\/journal\/note\/n_/);

  // Rien n'a changé : pas de nouvel appel en revenant.
  await page.goto('./#/synthese/semaine');
  await expect(page.getByTestId('recap')).toContainText('Trois notes cette semaine.');
  expect(appels.synthese).toBe(1);

  // Préciser la Synthèse ajoute une note au journal.
  await page.goto('./#/synthese');
  await page.getByTestId('precision-synthese').click();
  await page.keyboard.type('Le contre va mieux depuis mardi.');
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await expect(page.getByText('Ajouté à ton journal.')).toBeVisible();
});
