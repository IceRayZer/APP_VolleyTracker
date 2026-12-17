import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { finishOnboarding } from './helpers';

/**
 * Étape 13 : ouvrir l'app aux amis.
 * - Réglages → Inviter un ami : le lien de l'app, son QR code, la copie du lien.
 * - Synthèse → « Partager mon récap » : une image vue avant l'envoi, sans le texte des notes.
 */

async function telechargerImage(page: Page): Promise<Buffer> {
  const apercu = page.getByTestId('apercu-recap');
  await expect(apercu).toBeVisible();
  const lien = page.getByRole('link', { name: 'Ou la télécharger' });
  const bouton = page.getByRole('button', { name: 'Télécharger l’image' });
  const [fichier] = await Promise.all([page.waitForEvent('download'), (await lien.isVisible()) ? lien.click() : bouton.click()]);
  expect(fichier.suggestedFilename()).toMatch(/^volleytracker-(semaine|mois)-\d{4}-\d{2}-\d{2}\.png$/);
  return readFile((await fichier.path())!);
}

test('inviter un ami : le lien de l’app, en QR code et à copier', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await finishOnboarding(page);
  await page.goto('./#/reglages/inviter');
  const carte = page.getByTestId('inviter');
  await expect(carte.getByTestId('lien-app')).toHaveText(baseURL!);
  await expect(carte.getByRole('img', { name: /QR code du lien de l’app/ })).toBeVisible();
  await carte.getByRole('button', { name: 'Copier le lien' }).click();
  await expect(carte.getByRole('status')).toHaveText('Lien copié : colle-le dans un message.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(baseURL);
  await expect(carte).toContainText('18 ans et plus');
});

test('partager mon récap : une image au format portrait, vue avant l’envoi', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('./#/synthese');
  await page.getByRole('link', { name: 'Voir un exemple' }).click();
  await page.getByRole('radio', { name: 'Mois' }).click();
  await page.getByRole('button', { name: 'Partager mon récap' }).click();
  const png = await telechargerImage(page);
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await page.getByRole('button', { name: 'Fermer l’aperçu' }).click();
  await expect(page.getByTestId('apercu-recap')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Partager mon récap' })).toBeVisible();
});

test('l’accueil d’un nouvel ami dit par où commencer', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByText(/18 ans et plus/)).toBeVisible();
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await expect(page.getByText('Par où commencer')).toBeVisible();
  await expect(page.getByText(/coche tes jours de volley/)).toBeVisible();
});
