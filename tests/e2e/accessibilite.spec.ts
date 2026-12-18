import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finishOnboarding } from './helpers';

/**
 * Accessibilité (WCAG 2.1 niveau AA) vérifiée par axe-core sur chaque écran, en thème sombre et
 * clair : contrastes, noms des boutons et des champs, rôles, ordre des titres, langue.
 */

const PACK = readFileSync(new URL('./fixtures/programme.json', import.meta.url), 'utf8');
const FICHE = (JSON.parse(PACK) as { fiches: Array<{ id: string; titre: string }> }).fiches.find((f) => f.titre === 'Sauts de contre face au mur')!;

const ECRANS: Array<[string, string]> = [
  ['Coach', './#/coach'],
  ['Journal', './#/journal'],
  ['Nouvelle note', './#/journal/nouvelle/rapide'],
  ['Synthèse (exemple)', './#/synthese/exemple'],
  ['Synthèse saison (exemple)', './#/synthese/exemple/saison'],
  ['Programme', './#/programme'],
  ['Semaine', './#/programme/semaine'],
  ['Chantiers', './#/programme/chantiers'],
  ['Favoris', './#/programme/favoris'],
  ['Bibliothèque', './#/bibliotheque'],
  ['Fiche', `./#/bibliotheque/fiche/${FICHE.id}`],
  ['Terrain', './#/bibliotheque/terrain'],
  ['Placements', './#/bibliotheque/placements'],
  ['Placement (défense)', './#/bibliotheque/placements/d6-attaque-4'],
  ['Placement (réception)', './#/bibliotheque/placements/r6-base'],
  ['Réglages', './#/reglages'],
  ['Synthèse mois (exemple)', './#/synthese/exemple/mois'],
];

async function auditer(page: Page, nom: string): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.map((v) => `${nom} · ${v.id} (${v.impact}) : ${v.help}\n  ${v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')}${n.failureSummary ? ` [${n.failureSummary.split('\n').slice(1, 2).join('').trim()}]` : ''}`).join('\n  ')}`);
}

for (const theme of ['sombre', 'clair'] as const) {
  test(`accessibilité AA de chaque écran, thème ${theme}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: PACK }));
    await finishOnboarding(page);
    if (theme === 'clair') {
      await page.goto('./#/reglages');
      await page.getByRole('radio', { name: 'Clair' }).click();
    }
    const problemes: string[] = [];
    for (const [nom, url] of ECRANS) {
      await page.goto(url);
      await page.waitForTimeout(400);
      problemes.push(...(await auditer(page, nom)));
    }
    expect(problemes, problemes.join('\n')).toEqual([]);
  });
}
