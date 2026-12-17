import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext } from '@playwright/test';
import { finishOnboarding } from './helpers';

const PACK = readFileSync(new URL('./fixtures/programme.json', import.meta.url), 'utf8');
const FICHES = (JSON.parse(PACK) as { fiches: Array<{ id: string; titre: string }> }).fiches;
const GAINAGE = FICHES.find((f) => f.titre === 'Gainage planche')!;

async function servirLot(context: BrowserContext) {
  await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: PACK }));
}

test('séance du jour : composée selon le lieu et le temps, chaque exercice dit pourquoi, puis lancée', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await page.goto('./#/programme');
  await expect(page.getByRole('heading', { name: 'Où, combien de temps, pour quoi ?' })).toBeVisible();

  const seance = page.getByTestId('seance-du-jour');
  await page.getByRole('radio', { name: '30' }).click();
  await expect(seance.getByRole('heading', { level: 3 })).toHaveText('Séance du jour · 30 min à la maison');
  await expect(seance.getByRole('region', { name: 'Échauffement' })).toBeVisible();
  await expect(seance.getByRole('region', { name: 'Physique' })).toBeVisible();
  for (const raison of await seance.getByTestId('raison').allTextContents()) expect(raison.length).toBeGreaterThan(5);
  // À la maison, sans partenaire : pas d'exercice à deux.
  await expect(seance.getByText('Réception à deux, ballon lancé')).toHaveCount(0);

  // Récup : mobilité et respiration seulement.
  await page.getByRole('button', { name: 'Récup', exact: true }).click();
  await expect(seance.getByRole('region', { name: 'Mobilité et étirements' })).toBeVisible();
  await expect(seance.getByText('Squat au poids du corps')).toHaveCount(0);

  await page.getByRole('button', { name: 'Séance complète' }).click();
  await page.getByRole('button', { name: 'Lancer la séance' }).click();
  await expect(page.getByRole('heading', { name: 'Séance du jour · 30 min à la maison', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
});

test('chantier : ajouté, il guide la séance du jour, puis se règle', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await page.goto('./#/programme/chantiers');
  await page.getByRole('button', { name: 'Ajouter un chantier moi-même' }).click();
  await page.getByRole('group', { name: 'Sujet du chantier' }).getByRole('button', { name: 'Contre' }).click();

  const carte = page.getByTestId('carte-chantier');
  await expect(carte.getByRole('heading', { name: 'Contre' })).toBeVisible();
  await expect(carte.getByText('Réussi quand :')).toBeVisible();
  await expect(carte.getByTestId('carte-fiche').first()).toBeVisible();
  await expect(carte.getByText('Mains de contre en miroir')).toBeVisible();

  await page.getByRole('radio', { name: 'Aujourd’hui' }).click();
  const seance = page.getByTestId('seance-du-jour');
  await expect(seance.getByRole('heading', { level: 3 })).toHaveText(/^Contre · 20 min à la maison$/);
  await expect(seance.getByRole('region', { name: 'Tes chantiers' }).getByTestId('raison').first()).toHaveText(/^Ton chantier « Contre »/);

  await page.getByRole('radio', { name: 'Chantiers' }).click();
  await carte.getByRole('button', { name: 'C’est réglé' }).click();
  await expect(page.getByTestId('chantier-resolu')).toContainText('Contre');
  await expect(page.getByTestId('carte-chantier')).toHaveCount(0);
});

test('ma semaine : autour des jours de volley, avec l’avancement', async ({ page, context }) => {
  await servirLot(context);
  await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
  await finishOnboarding(page);
  await page.goto('./#/programme/semaine');
  await page.getByRole('button', { name: 'mardi' }).click();
  await page.getByRole('button', { name: 'jeudi' }).click();
  await expect(page.getByRole('button', { name: 'jeudi' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Préparer ma semaine' }).click();

  const semaine = page.getByTestId('carte-semaine');
  await expect(semaine.getByRole('heading', { name: 'Semaine du 14 décembre' })).toBeVisible();
  await expect(semaine.getByTestId('jour-semaine')).toHaveCount(7);
  await expect(semaine.getByText('Volley', { exact: true })).toHaveCount(2);
  await expect(semaine.getByTestId('seance-semaine')).toHaveCount(2);
  await expect(semaine.getByTestId('avancement-semaine')).toContainText('0 / 2 séances faites');

  // Refaire garde le même nombre de séances.
  await semaine.getByRole('button', { name: /Refaire cette semaine/ }).click();
  await expect(page.getByTestId('carte-semaine')).toHaveCount(1);
  await expect(page.getByTestId('seance-semaine')).toHaveCount(2);
});

test('favoris : ajouté depuis une fiche, listé, puis retiré ; « Pas pour moi » se remet', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await page.goto(`./#/bibliotheque/fiche/${GAINAGE.id}`);
  await page.getByRole('button', { name: 'Ajouter à mon programme' }).click();
  await expect(page.getByRole('button', { name: 'Dans mon programme' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('./#/programme/favoris');
  await expect(page.getByTestId('favori')).toHaveCount(1);
  await expect(page.getByTestId('favori')).toContainText('Gainage planche');
  await page.getByRole('button', { name: 'Retirer Gainage planche de mon programme' }).click();
  await expect(page.getByTestId('favori')).toHaveCount(0);

  await page.goto(`./#/bibliotheque/fiche/${GAINAGE.id}`);
  await page.getByRole('button', { name: 'Pas pour moi' }).click();
  await page.goto('./#/programme/favoris');
  await expect(page.getByRole('region', { name: 'Pas pour moi' })).toContainText('Gainage planche');
  await page.getByRole('button', { name: 'Remettre' }).click();
  await expect(page.getByRole('region', { name: 'Pas pour moi' })).toHaveCount(0);
});
