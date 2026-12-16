import { expect, test } from '@playwright/test';
import { FAKE_KEY, finishOnboarding, mockGemini } from './helpers';

test('premier lancement : accueil, puis le Coach en mode sans IA', async ({ page }) => {
  await finishOnboarding(page);
  await expect(page.getByText('Mode sans IA')).toBeVisible();
  // Au redémarrage, l'accueil ne revient pas.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Coach', level: 1 })).toBeVisible();
});

test('les 4 onglets, la Bibliothèque et les Réglages s’ouvrent', async ({ page }) => {
  await finishOnboarding(page);
  const nav = page.getByRole('navigation', { name: 'Onglets' });
  for (const name of ['Journal', 'Synthèse', 'Programme', 'Coach']) {
    await nav.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }
  await nav.getByRole('link', { name: 'Journal' }).click();
  await page.getByRole('link', { name: 'Bibliothèque' }).click();
  await expect(page.getByRole('heading', { name: 'Bibliothèque', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByRole('heading', { name: 'Journal', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page.getByRole('heading', { name: 'Réglages', level: 1 })).toBeVisible();
});

test('réglages : thème clair, taille du texte et journal technique', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByRole('radio', { name: 'Clair' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('radio', { name: 'Grande', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large');
  await expect(page.getByTestId('journal-technique')).toContainText('Accueil terminé');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('clé Gemini testée, enregistrée et jamais écrite dans le journal', async ({ page }) => {
  await mockGemini(page);
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill(FAKE_KEY);
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();
  await expect(card.getByText('La clé marche (modèle gemini-3.1-flash-lite).')).toBeVisible();
  await expect(page.getByTestId('journal-technique')).toContainText('Clé gemini testée');
  await expect(page.getByTestId('journal-technique')).not.toContainText(FAKE_KEY);
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page.getByText('Mode sans IA')).toBeHidden();
});

test('clé refusée : message clair et rien d’enregistré', async ({ page }) => {
  await mockGemini(page, 'invalid-key');
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill('AIzaMauvaiseCle');
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('La clé IA est refusée (invalide ou désactivée).')).toBeVisible();
  await expect(card.getByText(/Prête/)).toBeHidden();
});

test('verrou : la clé est chiffrée et demande le code après redémarrage', async ({ page }) => {
  await mockGemini(page);
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Réglages' }).click();
  const card = page.getByTestId('cle-gemini');
  await card.getByLabel('Ta clé').fill(FAKE_KEY);
  await card.getByRole('button', { name: 'Tester et enregistrer' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();

  const lock = page.getByTestId('verrou');
  await lock.getByLabel('Choisis un code').fill('ballon-2026');
  await lock.getByLabel('Retape le code').fill('ballon-2026');
  await lock.getByRole('button', { name: 'Activer le verrou' }).click();
  await expect(lock.getByText('Verrou activé.', { exact: true })).toBeVisible();

  await page.reload();
  await expect(card.getByText('Verrouillée')).toBeVisible();
  await lock.getByLabel('Ton code').fill('mauvais-code');
  await lock.getByRole('button', { name: 'Déverrouiller' }).click();
  await expect(lock.getByText('Code incorrect.')).toBeVisible();
  await lock.getByLabel('Ton code').fill('ballon-2026');
  await lock.getByRole('button', { name: 'Déverrouiller' }).click();
  await expect(card.getByText('Prête ••••WXYZ')).toBeVisible();
});

test('hors ligne : l’app s’ouvre en mode avion', async ({ page, context }) => {
  await finishOnboarding(page);
  // Attend que le service worker ait tout mis en cache et contrôle la page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Coach', level: 1 })).toBeVisible();
  await expect(page.getByText('Hors ligne : tout ce que tu fais est gardé sur ton appareil.')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Onglets' });
  await nav.getByRole('link', { name: 'Programme' }).click();
  await expect(page.getByRole('heading', { name: 'Programme', level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test('manifeste d’installation et icônes', async ({ request }) => {
  const res = await request.get('manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const manifest = (await res.json()) as {
    name: string;
    lang: string;
    display: string;
    start_url: string;
    icons: Array<{ src: string; purpose?: string }>;
  };
  expect(manifest).toMatchObject({ name: 'VolleyTracker', lang: 'fr', display: 'standalone' });
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok()).toBe(true);
  }
  expect((await request.get('icons/apple-touch-icon.png')).ok()).toBe(true);
});
