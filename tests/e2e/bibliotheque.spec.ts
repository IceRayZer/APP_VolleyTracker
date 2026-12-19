import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext } from '@playwright/test';
import { finishOnboarding } from './helpers';

/** Le jeu de validation de test (3 fiches) servi à la place de public/base/validation.json. */
async function servirLot(context: BrowserContext) {
  const pack = readFileSync(new URL('./fixtures/validation.json', import.meta.url), 'utf8');
  await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: pack }));
  await context.route('**/base/medias/*.jpg', (route) => {
    const n = route.request().url().endsWith('-1.jpg') ? 1 : 0;
    return route.fulfill({ contentType: 'image/jpeg', body: readFileSync(new URL(`./fixtures/dead-bug-${n}.jpg`, import.meta.url)) });
  });
}

test.describe('sans fiches générées', () => {
  // Les vraies fiches (public/base/) arrivent chaque nuit sur main : ce test fait comme si aucune n'existait.
  // Sans service worker, rien ne vient de son cache.
  test.use({ serviceWorkers: 'block' });

  test('sans jeu de validation, la Bibliothèque annonce les premières fiches', async ({ page, context }) => {
    await context.route('**/base/*.json', (route) => route.fulfill({ status: 404, body: '' }));
    await finishOnboarding(page);
    await page.getByRole('link', { name: 'Bibliothèque' }).click();
    await expect(page.getByRole('heading', { name: 'Bibliothèque', level: 1 })).toBeVisible();
    await expect(page.getByText('Les premières fiches arrivent bientôt')).toBeVisible();
  });
});

test('relire le jeu de validation et copier son avis', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Presse-papiers testé sous Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await servirLot(context);
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Bibliothèque' }).click();

  await expect(page.getByRole('heading', { name: 'Jeu de validation à relire' })).toBeVisible();
  await expect(page.getByTestId('progression')).toHaveText('0 / 3 relues');
  await expect(page.getByTestId('carte-fiche')).toHaveCount(3);

  // Filtres et recherche.
  await page.getByRole('group', { name: 'Filtrer par domaine' }).getByRole('button', { name: 'Renfo' }).click();
  await expect(page.getByTestId('carte-fiche')).toHaveCount(1);
  await expect(page.getByTestId('carte-fiche')).toContainText('Dead bug');
  await page.getByRole('group', { name: 'Filtrer par domaine' }).getByRole('button', { name: 'Toutes' }).click();
  await page.getByLabel('Chercher une fiche').fill('reception');
  await expect(page.getByTestId('carte-fiche')).toHaveCount(2);
  await page.getByLabel('Chercher une fiche').fill('');

  // Première fiche : juste.
  await page.getByTestId('carte-fiche').filter({ hasText: 'La manchette' }).click();
  await expect(page.getByTestId('titre-fiche')).toHaveText('La manchette : un plateau stable');
  await expect(page.getByTestId('repere-visuel')).toContainText('avant-bras');
  await expect(page.getByText('Synthèse originale (document © FIVB)')).toBeVisible();
  await page.getByRole('button', { name: 'C’est juste' }).click();
  await expect(page.getByRole('button', { name: 'C’est juste' })).toHaveAttribute('aria-pressed', 'true');

  // Fiche suivante : photos, dosage, points à vérifier, puis « à revoir » avec le détail.
  await page.getByRole('link', { name: 'Fiche suivante' }).click();
  await expect(page.getByTestId('titre-fiche')).toHaveText('Dead bug');
  await expect(page.getByRole('img', { name: 'Position : Départ' })).toBeVisible();
  await expect.poll(() => page.getByRole('img', { name: 'Position : Arrivée' }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByTestId('dosage')).toContainText('8 par côté');
  await expect(page.getByText('dead bug (exercises-dataset)')).toBeVisible();
  await page.getByRole('button', { name: 'À revoir' }).click();
  await expect(page.getByRole('heading', { name: 'Qu’est-ce qui ne va pas ?' })).toBeVisible();
  await page.getByRole('group', { name: 'Problèmes' }).getByRole('button', { name: 'Vocabulaire volley' }).click();
  await page.getByLabel('Ce que tu changerais (facultatif)').fill('Dire « gainage dynamique » dans le titre.');
  await page.getByLabel('Ce que tu changerais (facultatif)').blur();
  await expect(page.getByRole('group', { name: 'Problèmes' }).getByRole('button', { name: 'Vocabulaire volley' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Retour à la liste : la progression suit, et l'avis se copie.
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByTestId('progression')).toHaveText('2 / 3 relues');
  await page.getByRole('group', { name: 'Filtrer par relecture' }).getByRole('button', { name: 'À revoir' }).click();
  await expect(page.getByTestId('carte-fiche')).toHaveCount(1);
  await page.getByRole('button', { name: 'Copier mon avis' }).click();
  await expect(page.getByText('Copié. Colle-le dans la conversation avec Claude.')).toBeVisible();
  const copie = await page.evaluate(() => navigator.clipboard.readText());
  expect(copie).toContain('Relues : 2 / 3 · Justes : 1 · À revoir : 1');
  expect(copie).toContain('- Dead bug [Renforcement musculaire] (f_d9gxw9ykx37gzg4n) : Vocabulaire volley');
  expect(copie).toContain('« Dire « gainage dynamique » dans le titre. »');

  // L'avis reste après un redémarrage de l'app.
  await page.reload();
  await expect(page.getByTestId('progression')).toHaveText('2 / 3 relues');
});

test('une fiche se retrouve par un ancien identifiant (fusion)', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await page.goto('./#/bibliotheque/fiche/f_1rfyf4jhgcv5qsrv');
  await expect(page.getByTestId('titre-fiche')).toHaveText('Dead bug');
  await page.goto('./#/bibliotheque/fiche/f_inconnue');
  await expect(page.getByText('Cette fiche n’existe plus dans la base.')).toBeVisible();
});

/** Base complète de test : le sommaire, un pack « renfo » et un pack « technique », plus le jeu de validation. */
async function servirBase(context: BrowserContext) {
  await servirLot(context);
  const validation = JSON.parse(readFileSync(new URL('./fixtures/validation.json', import.meta.url), 'utf8')) as {
    fiches: Array<{ domaine: string }>;
  };
  const pack = (lot: string) => JSON.stringify({ ...validation, lot, fiches: validation.fiches.filter((f) => f.domaine === lot || (lot === 'technique' && f.domaine === 'mental')) });
  const date = '2026-12-17T10:00:00.000Z';
  const index = {
    format: 1,
    genereLe: date,
    packs: [
      { lot: 'validation', fiches: 3, consignes: 1, genereLe: date, vecteurs: false },
      { lot: 'technique', fiches: 2, consignes: 1, genereLe: date, vecteurs: true },
      { lot: 'renfo', fiches: 1, consignes: 1, genereLe: date, vecteurs: true },
    ],
  };
  await context.route('**/base/index.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(index) }));
  await context.route('**/base/technique.json', (route) => route.fulfill({ contentType: 'application/json', body: pack('technique') }));
  await context.route('**/base/renfo.json', (route) => route.fulfill({ contentType: 'application/json', body: pack('renfo') }));
  await context.route('**/base/*.vec.json', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ format: 1, lot: 'renfo', modele: 'gemini-embedding-001', dimension: 3, vecteurs: {} }) }),
  );
}

test('base complète : parcourir, chercher par les mots, et retrouver le jeu de validation', async ({ page, context }) => {
  await servirBase(context);
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Bibliothèque' }).click();

  await expect(page.getByRole('heading', { name: 'Bibliothèque', level: 1 })).toBeVisible();
  await expect(page.getByText('3 fiches', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Technique avec ballon' }).getByTestId('carte-fiche')).toHaveCount(1);
  await expect(page.getByTestId('carte-fiche')).toHaveCount(3);

  // Recherche par les mots, avec un synonyme du corps ; la recherche par le sens demande la clé.
  await page.getByLabel('Chercher une fiche').fill('abdos');
  await expect(page.getByTestId('carte-fiche')).toHaveCount(1);
  await expect(page.getByTestId('carte-fiche')).toContainText('Dead bug');
  await expect(page.getByTestId('resultats-sens')).toContainText('ajoute ta clé Gemini');

  // Une fiche de la base se lit sans les boutons de relecture.
  await page.getByTestId('carte-fiche').click();
  await expect(page.getByTestId('titre-fiche')).toHaveText('Dead bug');
  await expect(page.getByRole('button', { name: 'C’est juste' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Retour' }).click();

  // Le jeu de validation reste à relire, à part.
  await page.getByLabel('Chercher une fiche').fill('');
  await page.getByRole('link', { name: /Jeu de validation/ }).click();
  await expect(page.getByRole('heading', { name: 'Jeu de validation', level: 1 })).toBeVisible();
  await expect(page.getByTestId('progression')).toHaveText('0 / 3 relues');
  await page.getByTestId('carte-fiche').filter({ hasText: 'La manchette' }).click();
  await expect(page).toHaveURL(/#\/bibliotheque\/validation\/fiche\//);
  await page.getByRole('button', { name: 'C’est juste' }).click();
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.getByTestId('progression')).toHaveText('1 / 3 relues');
});

test('chaque fiche s’ouvre sur son schéma : posture du geste, silhouette des muscles', async ({ page, context }) => {
  await servirLot(context);
  await finishOnboarding(page);
  await page.goto('./#/bibliotheque/fiche/f_aydn9bnpnqtxsdh4');
  await expect(page.getByTestId('posture')).toBeVisible();
  await page.goto('./#/bibliotheque/fiche/f_d9gxw9ykx37gzg4n');
  await expect(page.getByTestId('silhouette')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abdominaux' })).toBeVisible();
});
