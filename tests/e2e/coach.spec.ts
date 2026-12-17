import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addGeminiKey, finishOnboarding } from './helpers';

const PACK = JSON.parse(readFileSync(new URL('./fixtures/validation.json', import.meta.url), 'utf8')) as { fiches: Array<{ id: string; titre: string }> };
const DEAD_BUG = PACK.fiches.find((f) => f.titre === 'Dead bug')!;
const MANCHETTE = PACK.fiches.find((f) => f.titre.startsWith('La manchette'))!;

async function servirLot(context: BrowserContext) {
  await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(PACK) }));
}

/** Faux Gemini : répond comme le Coach, avec une fiche de la liste reçue et une séance si on demande des minutes. */
async function mockCoachAI(page: Page) {
  const prompts: string[] = [];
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
    if (!body.generationConfig?.responseJsonSchema) {
      await reply('prêt');
      return;
    }
    const prompt = body.contents.at(-1)?.parts[0]?.text ?? '';
    prompts.push(prompt);
    const ids = [...prompt.matchAll(/- \[(f_[a-z0-9]+)\]/g)].map((m) => m[1]!);
    const seance = /minutes/.test(prompt) && ids.includes(DEAD_BUG.id);
    await reply(
      JSON.stringify({
        reponse: 'Le gainage t’aide à rester stable en défense.\n\nCommence doucement, sans creuser le dos.',
        exercices: ids.slice(0, 2).map((ficheId) => ({ ficheId, pourquoi: 'Utile pour ta question.' })).concat([{ ficheId: 'f_invente', pourquoi: 'Inventée.' }]),
        seance: {
          proposer: seance,
          titre: seance ? 'Gainage express' : '',
          items: seance ? [{ ficheId: DEAD_BUG.id, dureeMin: 6, series: 3, repetitions: '8 par côté', duree: '' }] : [],
        },
        relance: 'As-tu un tapis à la maison ?',
      }),
    );
  });
  return prompts;
}

async function poser(page: Page, question: string) {
  await page.getByTestId('question-coach').click();
  await page.keyboard.type(question);
  await page.getByRole('button', { name: 'Demander' }).click();
}

test('sans clé IA, le Coach montre les fiches qui parlent de la question', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await expect(page.getByText('Par exemple')).toBeVisible();

  // Une suggestion remplit le champ, sans l'envoyer.
  const suggestion = page.getByTestId('suggestion-coach').first();
  const texte = (await suggestion.textContent()) ?? '';
  await suggestion.click();
  await expect(page.getByTestId('question-coach')).toHaveText(texte);
  await page.getByTestId('question-coach').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');

  await poser(page, 'Je rate mes manchettes');
  const echange = page.getByTestId('echange-coach');
  await expect(echange.getByText('Réponse sans IA')).toBeVisible();
  await expect(echange.getByTestId('carte-fiche').first()).toContainText(MANCHETTE.titre);
  // La carte ouvre la fiche.
  await echange.getByTestId('carte-fiche').first().click();
  await expect(page.getByRole('heading', { name: MANCHETTE.titre })).toBeVisible();
});

test('le Coach répond avec de vraies fiches et une séance à enregistrer', async ({ page, context }) => {
  await servirLot(context);
  const prompts = await mockCoachAI(page);
  await finishOnboarding(page);
  await addGeminiKey(page);

  await poser(page, 'Donne-moi 10 minutes de gainage, dead bug compris');
  const reponse = page.getByTestId('reponse-coach');
  await expect(reponse.getByText('Le gainage t’aide à rester stable en défense.')).toBeVisible();
  await expect(reponse.getByText('Commence doucement, sans creuser le dos.')).toBeVisible();
  // La fiche inventée par l'IA est écartée : seules les fiches de l'app restent.
  await expect(reponse.getByTestId('carte-fiche')).toHaveCount(Math.min(2, (prompts[0]?.match(/- \[f_/g) ?? []).length));
  await expect(reponse.getByTestId('carte-fiche').first()).toBeVisible();
  await expect(reponse.getByText('As-tu un tapis à la maison ?')).toBeVisible();
  expect(prompts[0]).toContain(`[${DEAD_BUG.id}]`);

  const seance = page.getByTestId('seance-coach');
  await expect(seance.getByRole('heading', { name: 'Gainage express' })).toBeVisible();
  await expect(seance).toContainText('3 × 8 par côté');
  await seance.getByRole('button', { name: 'Enregistrer la séance' }).click();
  await expect(seance.getByText('Séance enregistrée')).toBeVisible();

  // La conversation est gardée sur l'appareil, et la question suivante part avec le contexte.
  await page.reload();
  await expect(page.getByText('Séance enregistrée')).toBeVisible();
  await poser(page, 'Et pour la manchette ?');
  await expect(page.getByTestId('echange-coach')).toHaveCount(2);

  await page.getByRole('button', { name: 'Effacer la conversation' }).click();
  await page.getByRole('button', { name: 'Toucher encore pour tout effacer' }).click();
  await expect(page.getByTestId('echange-coach')).toHaveCount(0);
  await expect(page.getByText('Par exemple')).toBeVisible();
});

test('le profil de joueur se règle depuis le Coach', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Modifier mon profil' }).click();
  const profil = page.getByTestId('profil');
  await expect(profil).toBeVisible();
  await profil.getByRole('radio', { name: 'Intermédiaire' }).click();
  await profil.getByRole('button', { name: 'Libéro' }).click();
  await page.getByLabel('Présente-toi').fill('Je joue le mardi soir.');
  await page.getByLabel('Tu joues depuis').click();
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByText('niveau intermédiaire')).toBeVisible();
  await expect(page.getByText('postes : libéro')).toBeVisible();
  await expect(page.getByText('« Je joue le mardi soir. »')).toBeVisible();
});

test('l’essai des 20 questions s’ouvre depuis les réglages', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByRole('link', { name: 'Essai du Coach : 20 questions types' }).click();
  await expect(page.getByRole('heading', { name: 'Essai du Coach', level: 1 })).toBeVisible();
  await expect(page.getByTestId('question-essai')).toHaveCount(20);
  await expect(page.getByTestId('score-essai')).toHaveText('0 / 20');
});
