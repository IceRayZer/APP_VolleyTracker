import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { FAKE_KEY, finishOnboarding } from './helpers';

/**
 * Contrat de données dans un vrai navigateur :
 * - la base du socle (v1) passe en v2 sans rien perdre ;
 * - une sauvegarde chiffrée faite sur un appareil se restaure sur un autre.
 */

test.use({ serviceWorkers: 'block' });

/** Page vide de la même origine, servie par le test, qui écrit une base v1 comme le socle la laissait. */
const SEED_V1 = `<!doctype html><meta charset="utf-8"><title>seed</title><script>
const req = indexedDB.open('volleytracker', 10); // Dexie : version 1 = 10 pour IndexedDB
req.onupgradeneeded = () => {
  const db = req.result;
  db.createObjectStore('kv', { keyPath: 'key' });
  const logs = db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
  logs.createIndex('at', 'at');
  logs.createIndex('level', 'level');
  db.createObjectStore('secrets', { keyPath: 'id' });
};
req.onsuccess = () => {
  const db = req.result;
  const tx = db.transaction(['kv', 'logs', 'secrets'], 'readwrite');
  tx.objectStore('kv').put({ key: 'settings', updatedAt: 1, value: {
    onboardingDone: true, theme: 'light', textSize: 'large',
    modelOverrides: { gemini: {}, groq: {} }, resolvedModels: { gemini: {}, groq: {} },
    dictation: { engine: 'gemini-live', mode: 'VERBATIM' } } });
  tx.objectStore('logs').add({ at: 1, level: 'info', area: 'demarrage', message: 'Version du socle' });
  tx.objectStore('secrets').put({ id: 'gemini', mode: 'plain', value: '${FAKE_KEY}', hint: 'WXYZ', updatedAt: 1 });
  tx.oncomplete = () => { db.close(); document.title = 'ok'; };
};
</script>`;

async function idb<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(
    (body) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('volleytracker');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          // eslint-disable-next-line @typescript-eslint/no-implied-eval
          Promise.resolve(new Function('db', body)(db)).then(
            (v) => {
              db.close();
              resolve(v);
            },
            (e) => {
              db.close();
              reject(e);
            },
          );
        };
      }),
    fn,
  ) as Promise<T>;
}

test('la base du socle (v1) passe en v2 sans rien perdre', async ({ page }) => {
  await page.route('**/APP_VolleyTracker/seed-v1.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: SEED_V1 }),
  );
  await page.goto('./seed-v1.html');
  await expect(page).toHaveTitle('ok');

  await page.goto('./#/reglages');
  await expect(page.getByRole('heading', { name: 'Réglages', level: 1 })).toBeVisible();
  // Réglages, clé et préférences de dictée d'avant la mise à jour sont toujours là.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large');
  await expect(page.getByTestId('cle-gemini').getByText('Prête ••••WXYZ')).toBeVisible();
  await expect(page.getByTestId('sauvegarde').getByText('Sur cet appareil : 0 note')).toBeVisible();

  const after = await idb<{ version: number; stores: string[]; logs: number }>(
    page,
    `return new Promise((ok) => {
      const r = db.transaction('logs').objectStore('logs').count();
      r.onsuccess = () => ok({ version: db.version, stores: [...db.objectStoreNames], logs: r.result });
    });`,
  );
  expect(after.version).toBe(20);
  expect(after.stores).toEqual(
    expect.arrayContaining(['kv', 'logs', 'secrets', 'notes', 'media', 'chantiers', 'seances', 'programmes', 'jobs']),
  );
  expect(after.logs).toBeGreaterThanOrEqual(1);
});

const NOTE = {
  id: 'n_0000000000test0001',
  createdAt: 1_765_900_000_000,
  updatedAt: 1_765_900_000_000,
  kind: 'bilan',
  day: '2026-12-16',
  text: 'Réception trop haute, plier les jambes.',
  edited: false,
  audio: { mediaId: 'm_0000000000test0001', mimeType: 'audio/webm', durationMs: 1000, bytes: 4 },
  pipeline: { transcription: 'faite', analyse: 'en-attente' },
  sujets: ['reception'],
  tags: [],
  links: { fiches: [], chantiers: [] },
};

test('sauvegarde chiffrée sur un appareil, restaurée sur un autre', async ({ page, browser }, testInfo) => {
  const PHRASE = 'ballon jaune au filet';
  await finishOnboarding(page);
  await idb(
    page,
    `return new Promise((ok, ko) => {
      const tx = db.transaction(['notes', 'media'], 'readwrite');
      tx.objectStore('notes').put(${JSON.stringify(NOTE)});
      tx.objectStore('media').put({ id: 'm_0000000000test0001', createdAt: 1, updatedAt: 1, kind: 'audio',
        ownerId: '${NOTE.id}', mimeType: 'audio/webm', bytes: 4, durationMs: 1000,
        data: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }) });
      tx.oncomplete = () => ok(true);
      tx.onerror = () => ko(tx.error);
    });`,
  );

  await page.goto('./#/reglages');
  const card = page.getByTestId('sauvegarde');
  await expect(card.getByText('Sur cet appareil : 1 note, 1 audio')).toBeVisible();
  await expect(card.getByText('Dernière sauvegarde : jamais.')).toBeVisible();
  await card.getByLabel('Phrase secrète', { exact: true }).fill(PHRASE);
  await card.getByLabel('Retape la phrase').fill(PHRASE);
  const downloadPromise = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Créer la sauvegarde' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^volleytracker-sauvegarde-\d{4}-\d{2}-\d{2}\.vtbak$/);
  // Le fichier est passé par son contenu : setInputFiles ignore les chemins avec des accents.
  const file = {
    name: download.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: await readFile(await download.path()),
  };
  await expect(card.getByText(/Sauvegarde créée/)).toBeVisible();
  await expect(card.getByText(/Dernière sauvegarde : le/)).toBeVisible();

  // Autre appareil : navigateur neuf.
  const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL, locale: 'fr-FR', serviceWorkers: 'block' });
  const page2 = await other.newPage();
  await finishOnboarding(page2);
  await page2.goto('./#/reglages');
  const card2 = page2.getByTestId('sauvegarde');
  await expect(card2.getByText('Sur cet appareil : 0 note')).toBeVisible();
  await card2.getByTestId('fichier-sauvegarde').setInputFiles(file);
  await expect(card2.getByText(/Sauvegarde du .*, faite avec la version/)).toBeVisible();

  await card2.getByLabel('Phrase secrète de la sauvegarde').fill('pas la bonne phrase');
  await card2.getByRole('button', { name: 'Restaurer' }).click();
  await expect(card2.getByText('Phrase secrète incorrecte (ou fichier abîmé).')).toBeVisible();

  await card2.getByLabel('Phrase secrète de la sauvegarde').fill(PHRASE);
  await card2.getByRole('button', { name: 'Restaurer' }).click();
  await expect(card2.getByText('Restauration terminée : 2 éléments ajoutés ou mis à jour.')).toBeVisible();
  await expect(card2.getByText('Sur cet appareil : 1 note, 1 audio')).toBeVisible();

  const restored = await idb<{ text: string; bytes: number[] }>(
    page2,
    `return new Promise((ok) => {
      const tx = db.transaction(['notes', 'media']);
      const n = tx.objectStore('notes').get('${NOTE.id}');
      const m = tx.objectStore('media').get('m_0000000000test0001');
      tx.oncomplete = async () => ok({ text: n.result.text, bytes: [...new Uint8Array(await m.result.data.arrayBuffer())] });
    });`,
  );
  expect(restored).toEqual({ text: NOTE.text, bytes: [1, 2, 3, 4] });
  await other.close();
});
