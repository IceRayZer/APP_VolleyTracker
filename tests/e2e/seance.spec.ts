import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { finishOnboarding } from './helpers';

const PACK = readFileSync(new URL('./fixtures/validation.json', import.meta.url), 'utf8');
const DEAD_BUG = (JSON.parse(PACK) as { fiches: Array<{ id: string; titre: string }> }).fiches.find((f) => f.titre === 'Dead bug')!;

async function servirLot(context: BrowserContext) {
  await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: PACK }));
}

async function ouvrirDeadBug(page: Page) {
  await page.goto(`./#/bibliotheque/fiche/${DEAD_BUG.id}`);
  await expect(page.getByTestId('titre-fiche')).toHaveText('Dead bug');
}

test('une séance entière en touchant seulement « Suivant », puis son bilan', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await ouvrirDeadBug(page);
  await page.getByRole('button', { name: 'Faire maintenant' }).click();

  // Aperçu, puis départ.
  await expect(page.getByRole('heading', { name: 'Dead bug', level: 1 })).toBeVisible();
  await expect(page.getByText('1 exercice')).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();

  const suivant = page.getByRole('button', { name: 'Suivant' });
  const consigne = page.getByTestId('consigne');
  const attendu = [
    ['Exercice 1 sur 1', '3 séries de 8 par côté'],
    ['Série 1 sur 3', '8 par côté'],
    ['Repos', 'Ensuite : série 2 sur 3'],
    ['Série 2 sur 3', '8 par côté'],
    ['Repos', 'Ensuite : série 3 sur 3'],
    ['Série 3 sur 3', '8 par côté'],
  ];
  for (const [libelle, texte] of attendu) {
    await expect(page.getByTestId('libelle')).toHaveText(libelle!);
    await expect(consigne).toHaveText(texte!);
    if (libelle === 'Repos') await expect(page.getByTestId('minuteur')).toHaveText(/^0:4[0-5]$/);
    await suivant.click();
  }
  await expect(page.getByTestId('seance-finie')).toBeVisible();

  // Difficulté en un geste : la prochaine fois, le Programme ajuste.
  await page.getByRole('group', { name: 'Difficulté de la séance' }).getByRole('button', { name: 'Dur' }).click();
  await expect(page.getByTestId('ressenti').getByRole('status')).toHaveText('Noté : la prochaine fois, une version plus facile.');

  // Le bilan part dans le Journal, relié à la séance.
  await page.getByRole('link', { name: 'Faire le bilan dans le Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Bilan de séance', level: 1 })).toBeVisible();

  // La séance est rangée comme faite dans le Programme.
  await page.goto('./#/programme');
  const carte = page.getByTestId('carte-seance').filter({ hasText: 'Dead bug' });
  await expect(carte.getByText('Faite', { exact: true })).toBeVisible();
  await expect(carte.getByRole('link', { name: 'Refaire' })).toBeVisible();
});

test('les étapes minutées avancent toutes seules, avec pause', async ({ page, context }) => {
  await servirLot(context);
  await page.clock.install();
  await finishOnboarding(page);
  await ouvrirDeadBug(page);
  await page.getByRole('button', { name: 'Faire maintenant' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByTestId('minuteur')).toHaveText('0:45');

  await page.clock.runFor(10_000);
  await expect(page.getByTestId('minuteur')).toHaveText('0:35');
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(60_000);
  await expect(page.getByTestId('minuteur')).toHaveText('0:35');
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await page.clock.runFor(36_000);
  await expect(page.getByTestId('libelle')).toHaveText('Série 2 sur 3');

  // Quitter garde l'avancée : la séance reste à faire.
  await page.getByRole('link', { name: 'Quitter la séance' }).click();
  await expect(page.getByTestId('carte-seance').filter({ hasText: 'Dead bug' }).getByRole('link', { name: 'Lancer' })).toBeVisible();
});
