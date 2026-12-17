import { expect, test } from '@playwright/test';
import { finishOnboarding } from './helpers';

test('terrain et rotations : changer de rotation, de moment et de système', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Bibliothèque' }).click();
  await page.getByRole('link', { name: /Terrain et rotations/ }).click();
  await expect(page.getByRole('heading', { name: 'Terrain et rotations', level: 1 })).toBeVisible();

  const terrain = page.getByTestId('terrain');
  await expect(terrain.getByTestId('joueur')).toHaveCount(6);
  await expect(page.getByTestId('rotation')).toHaveText('Joueur 1 en zone 1');
  await page.getByRole('button', { name: 'Rotation suivante' }).click();
  await expect(page.getByTestId('rotation')).toHaveText('Joueur 1 en zone 6');

  await page.getByRole('radiogroup', { name: 'Système de jeu' }).getByRole('radio', { name: '5-1' }).click();
  await expect(terrain.getByRole('listitem').filter({ hasText: 'Libéro' })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Qui sert' }).getByRole('radio', { name: 'On sert' }).click();
  await expect(terrain.getByText('sert', { exact: true })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Moment' }).getByRole('radio', { name: 'Défense' }).click();
  await expect(page.getByText(/chacun rejoint son poste/)).toBeVisible();
  await page.getByLabel('Règle de position').check();
});

test('gestes en images : image par image', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('./#/bibliotheque/gestes');
  await page.getByRole('group', { name: 'Choisir un geste' }).getByRole('button', { name: 'Manchette' }).click();
  await expect(page.getByTestId('legende-posture')).toContainText('1/2');
  await page.getByRole('button', { name: 'Image suivante' }).click();
  await expect(page.getByTestId('legende-posture')).toContainText('2/2');
  await expect(page.getByTestId('legende-posture')).toContainText('plateau');
});
