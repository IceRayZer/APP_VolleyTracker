import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { finishOnboarding } from './helpers';

/**
 * Étape 12 dans un vrai navigateur :
 * - synchronisation par Gist entre deux appareils (deux contextes, un faux GitHub en mémoire) ;
 * - rappel de sauvegarde après 7 jours ;
 * - export de la semaine vers l'agenda (.ics).
 */

const JETON = 'ghp_' + 'T'.repeat(36);
const PHRASE = 'filet bleu sous le soleil';

interface FauxGist {
  id: string;
  description: string;
  files: Record<string, { filename: string; content: string }>;
  updated_at: string;
}

/** Faux api.github.com : un seul compte, des Gists gardés en mémoire pour le test. */
function fauxGitHub() {
  const gists = new Map<string, FauxGist>();
  const contenus: string[] = [];
  let n = 0;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' };
  const installer = async (ctx: BrowserContext) => {
    await ctx.route('https://api.github.com/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (req.headers()['authorization'] !== `Bearer ${JETON}`) return json(401, { message: 'Bad credentials' });
      const liste = [...gists.values()];
      if (url.pathname === '/gists' && req.method() === 'GET') {
        return json(200, liste.map((g) => ({ ...g, files: Object.fromEntries(Object.keys(g.files).map((k) => [k, { filename: k, size: g.files[k]!.content.length }])) })));
      }
      if (url.pathname === '/gists' && req.method() === 'POST') {
        const corps = req.postDataJSON() as { description: string; files: Record<string, { content: string }> };
        n += 1;
        const g: FauxGist = { id: `g${n}`, description: corps.description, files: {}, updated_at: new Date().toISOString() };
        for (const [k, v] of Object.entries(corps.files)) g.files[k] = { filename: k, content: v.content };
        gists.set(g.id, g);
        contenus.push(...Object.values(corps.files).map((f) => f.content));
        return json(201, g);
      }
      const m = /^\/gists\/([^/]+)$/.exec(url.pathname);
      const g = m ? gists.get(decodeURIComponent(m[1]!)) : undefined;
      if (!g) return json(404, { message: 'Not Found' });
      if (req.method() === 'GET') return json(200, g);
      if (req.method() === 'PATCH') {
        const corps = req.postDataJSON() as { files: Record<string, { content: string } | null> };
        for (const [k, v] of Object.entries(corps.files)) {
          if (v === null) delete g.files[k];
          else {
            g.files[k] = { filename: k, content: v.content };
            contenus.push(v.content);
          }
        }
        g.updated_at = new Date().toISOString();
        return json(200, g);
      }
      return json(405, { message: 'Method not allowed' });
    });
  };
  return { gists, contenus, installer };
}

async function activer(page: Page) {
  await page.goto('./#/reglages');
  const carte = page.getByTestId('synchro');
  await carte.getByRole('button', { name: 'Activer la synchronisation' }).click();
  await carte.getByLabel('Jeton GitHub').fill(JETON);
  await carte.getByLabel('Phrase secrète de la synchronisation').fill(PHRASE);
  await carte.getByLabel('Retape la phrase').fill(PHRASE);
  await carte.getByRole('button', { name: 'Activer' }).click();
  await expect(carte.getByTestId('etat-synchro')).toContainText('Dernière synchronisation', { timeout: 20_000 });
}

test.describe('synchronisation par Gist', () => {
  test.use({ serviceWorkers: 'block' });

  test('un chantier créé sur le téléphone arrive sur l’ordinateur, chiffré en route', async ({ browser }) => {
    test.setTimeout(90_000);
    const github = fauxGitHub();
    const telephone = await browser.newContext();
    const ordinateur = await browser.newContext();
    await github.installer(telephone);
    await github.installer(ordinateur);
    const a = await telephone.newPage();
    const b = await ordinateur.newPage();
    await finishOnboarding(a);
    await finishOnboarding(b);

    // Appareil A : un chantier, puis la synchro (crée le Gist).
    await a.goto('./#/programme/chantiers');
    await a.getByRole('button', { name: 'Ajouter un chantier moi-même' }).click();
    await a.getByRole('group', { name: 'Sujet du chantier' }).getByRole('button', { name: 'Contre' }).click();
    await expect(a.getByTestId('carte-chantier')).toHaveCount(1);
    await activer(a);
    expect(github.gists.size).toBe(1);
    const gist = [...github.gists.values()][0]!;
    expect(Object.keys(gist.files)).toContain('volleytracker-synchro.json');
    // Rien de lisible chez GitHub : ni le sujet, ni le jeton.
    for (const c of github.contenus) {
      expect(c).not.toContain('Contre');
      expect(c).not.toContain('contre');
      expect(c).not.toContain(JETON);
    }

    // Appareil B : même jeton et même phrase, il retrouve le Gist et fusionne.
    await activer(b);
    expect(github.gists.size).toBe(1);
    await b.goto('./#/programme/chantiers');
    await expect(b.getByTestId('carte-chantier').getByRole('heading', { name: 'Contre' })).toBeVisible();

    // Une mauvaise phrase sur un 3e appareil : refusée, et rien n'est écrasé.
    const avant = JSON.stringify(gist.files);
    const tablette = await browser.newContext();
    await github.installer(tablette);
    const c = await tablette.newPage();
    await finishOnboarding(c);
    await c.goto('./#/reglages');
    const carte = c.getByTestId('synchro');
    await carte.getByRole('button', { name: 'Activer la synchronisation' }).click();
    await carte.getByLabel('Jeton GitHub').fill(JETON);
    await carte.getByLabel('Phrase secrète de la synchronisation').fill('une toute autre phrase');
    await carte.getByLabel('Retape la phrase').fill('une toute autre phrase');
    await carte.getByRole('button', { name: 'Activer' }).click();
    await expect(carte.getByRole('status')).toContainText('phrase', { timeout: 20_000 });
    expect(JSON.stringify(gist.files)).toBe(avant);
    await Promise.all([telephone.close(), ordinateur.close(), tablette.close()]);
  });
});

test('le rappel de sauvegarde revient après 7 jours, et « Plus tard » le range', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T10:00:00') });
  await finishOnboarding(page);
  // Une note, pour qu'il y ait quelque chose à sauvegarder.
  await page.goto('./#/journal/nouvelle/rapide');
  await page.getByTestId('editeur-dictee').click();
  await page.keyboard.type('Bonne séance de réception ce soir.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/#\/journal\/note\//);
  await page.goto('./#/coach');
  await expect(page.getByTestId('rappels')).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00'));
  await page.reload();
  const rappel = page.getByTestId('rappel').filter({ hasText: 'sauvegarde' });
  await expect(rappel).toBeVisible();
  await rappel.getByRole('button', { name: 'Plus tard' }).click();
  await expect(rappel).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('rappel').filter({ hasText: 'sauvegarde' })).toHaveCount(0);
});

test('la semaine part dans l’agenda en fichier .ics', async ({ page, context }) => {
  const PACK = await readFile(new URL('./fixtures/programme.json', import.meta.url), 'utf8');
  await context.route('**/base/validation.json', (route) => route.fulfill({ contentType: 'application/json', body: PACK }));
  await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
  await finishOnboarding(page);
  await page.goto('./#/programme/semaine');
  await page.getByRole('button', { name: 'mardi' }).click();
  await page.getByRole('button', { name: 'Préparer ma semaine' }).click();
  const agenda = page.getByTestId('agenda');
  await expect(agenda).toBeVisible();
  await agenda.getByRole('combobox').selectOption('19:00');
  const [fichier] = await Promise.all([page.waitForEvent('download'), agenda.getByRole('button', { name: 'Ajouter à mon agenda' }).click()]);
  expect(fichier.suggestedFilename()).toBe('volleytracker-2026-12-14.ics');
  const ics = await readFile((await fichier.path())!, 'utf8');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics.match(/BEGIN:VEVENT/g)?.length).toBeGreaterThanOrEqual(1);
  expect(ics).toMatch(/DTSTART:202612\d\dT190000/);
  expect(ics).not.toContain('DTSTART:20261215'); // mardi 15 = jour de volley, pas de séance perso
});
