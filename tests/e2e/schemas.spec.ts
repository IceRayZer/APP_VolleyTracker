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

test('placements : de la galerie au détail, variantes et formats', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Bibliothèque' }).click();
  await page.getByRole('link', { name: /Placements/ }).click();
  await expect(page.getByRole('heading', { name: 'Placements', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Réception', level: 2 })).toBeVisible();

  // Les schémas du club en 6 contre 6.
  await page.getByRole('link', { name: /Réception en W/ }).click();
  await expect(page.getByRole('heading', { name: 'Réception en W', level: 1 })).toBeVisible();
  await expect(page.getByTestId('placement-joueur')).toHaveCount(6);
  await expect(page.getByTestId('qui-va-ou')).toContainText('Lib (libéro) : au centre, au milieu');
  await expect(page.getByRole('img', { name: /Schéma Réception en W/ })).toBeVisible();

  await page.goto('./#/bibliotheque/placements/d6-attaque-4');
  await page.getByRole('radiogroup', { name: 'Variante' }).getByRole('radio', { name: 'Contre diagonale' }).click();
  await expect(page.getByText('La ligne reste ouverte', { exact: false })).toBeVisible();
  await expect(page.getByText(/Zone sombre : l’ombre du contre/)).toBeVisible();

  // Retour à la galerie, puis le 2 contre 2.
  await page.getByRole('link', { name: 'Toutes les situations en 6 contre 6' }).click();
  await page.getByRole('group', { name: 'Nombre de joueurs' }).getByRole('button', { name: '2 contre 2' }).click();
  await expect(page).toHaveURL(/placements\/2$/);
  await page.getByRole('link', { name: /Un contreur, un défenseur/ }).click();
  await expect(page.getByTestId('placement-joueur')).toHaveCount(2);
  await expect(page.getByText(/un doigt pour la ligne/)).toBeVisible();
});
