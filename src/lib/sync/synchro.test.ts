import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '../backup/backup';
import { fromBase64, toBase64 } from '../crypto/vault';
import { db, VolleyDB } from '../store/db';
import { chantiers, notes } from '../store/entities';
import { loadSecrets, saveKey } from '../store/secrets';
import { FICHIER_META, fichiersAEnvoyer, GistError, lireContenu, nomMorceau, TAILLE_MORCEAU, type ClientGist, type Gist } from './gist';
import { configuration, synchroniser } from './synchro';

const PHRASE = 'ballon jaune au filet';
const FAST = 1_000;

/** Faux GitHub : un seul compte, des Gists en mémoire. */
function fauxGitHub() {
  const gists = new Map<string, Gist>();
  let n = 0;
  const ecritures: string[] = [];
  const client: ClientGist = {
    async trouver() {
      return [...gists.values()].find((g) => g.files[FICHIER_META]) ?? null;
    },
    async lire(id) {
      return gists.get(id) ?? null;
    },
    async ecrire(id, fichiers) {
      const avant = id ? gists.get(id) : undefined;
      if (id && !avant) throw new GistError('introuvable');
      const files: Gist['files'] = { ...(avant?.files ?? {}) };
      for (const [nom, f] of Object.entries(fichiers)) {
        if (f === null) delete files[nom];
        else files[nom] = { filename: nom, content: f.content, truncated: false };
      }
      const g: Gist = { id: id ?? `g${++n}`, updated_at: new Date(Date.now() + ecritures.length).toISOString(), files };
      gists.set(g.id, g);
      ecritures.push(g.id);
      return g;
    },
  };
  return { client, gists, ecritures };
}

async function autreAppareil(gh: ReturnType<typeof fauxGitHub>, change: (d: VolleyDB) => Promise<void>) {
  const d = new VolleyDB(`autre-${Math.random().toString(36).slice(2)}`);
  await d.open();
  const g = (await gh.client.trouver())!;
  await importBackup(new Blob([fromBase64(lireContenu(g)!.base64)]), PHRASE, { target: d });
  await change(d);
  const out = await exportBackup(PHRASE, { pourSynchro: true, target: d, iterations: FAST });
  await gh.client.ecrire(g.id, fichiersAEnvoyer(toBase64(new Uint8Array(await out.blob.arrayBuffer())), { app: 'VolleyTracker', format: 1, empreinte: out.empreinte, envoyeLe: Date.now() }, g));
  d.close();
  await Dexie.delete(d.name);
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await loadSecrets();
});

afterAll(() => db.close());

describe('morceaux du Gist', () => {
  it('découpe, recolle, et retire les morceaux en trop', () => {
    const long = 'A'.repeat(TAILLE_MORCEAU * 2 + 10);
    const f = fichiersAEnvoyer(long, { app: 'VolleyTracker', format: 1, empreinte: 'e', envoyeLe: 1 });
    expect(Object.keys(f).sort()).toEqual([FICHIER_META, nomMorceau(0), nomMorceau(1), nomMorceau(2)].sort());
    const g: Gist = { id: 'g', updated_at: '', files: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { content: v!.content }])) };
    expect(lireContenu(g)?.base64).toBe(long);
    const court = fichiersAEnvoyer('BB', { app: 'VolleyTracker', format: 1, empreinte: 'e2', envoyeLe: 2 }, g);
    expect(court[nomMorceau(1)]).toBeNull();
    expect(court[nomMorceau(2)]).toBeNull();
    // Un morceau coupé par l'API : la copie est signalée abîmée.
    expect(() => lireContenu({ ...g, files: { ...g.files, [nomMorceau(1)]: { content: 'x', truncated: true } } })).toThrow(GistError);
    expect(lireContenu({ id: 'x', updated_at: '', files: { 'autre.txt': { content: 'x' } } })).toBeNull();
  });
});

describe('synchronisation', () => {
  it('ne fait rien sans jeton ni phrase', async () => {
    expect(configuration()).toBe('absente');
    expect(await synchroniser({ client: fauxGitHub().client })).toEqual({ statut: 'inactive' });
  });

  it('crée le Gist, n’envoie rien quand rien n’a changé, reçoit ce qu’un autre appareil a ajouté', async () => {
    const gh = fauxGitHub();
    await saveKey('github', 'ghp_faux');
    await saveKey('sync', PHRASE);
    expect(configuration()).toBe('prete');
    await notes.create({ day: '2026-12-17', kind: 'rapide', text: 'Réception mieux', pipeline: { transcription: 'sans-objet', analyse: 'en-attente' } });

    expect(await synchroniser({ client: gh.client, iterations: FAST })).toEqual({ statut: 'faite', recus: 0, envoye: true });
    expect(gh.ecritures).toHaveLength(1);
    const g = [...gh.gists.values()][0]!;
    // GitHub ne voit qu'un texte chiffré.
    expect(JSON.stringify(g.files)).not.toContain('Réception');

    // Rien de neuf : pas de nouvelle écriture.
    expect(await synchroniser({ client: gh.client, iterations: FAST })).toEqual({ statut: 'faite', recus: 0, envoye: false });
    expect(gh.ecritures).toHaveLength(1);

    // L'autre appareil ajoute un chantier.
    await autreAppareil(gh, async (d) => {
      await d.chantiers.put({ id: 'c_autre', createdAt: 5, updatedAt: 5, titre: 'Contre', sujet: 'contre', statut: 'actif', priorite: 1, origine: 'moi', preuves: [], fiches: [] });
    });
    expect(gh.ecritures).toHaveLength(2);
    expect(await synchroniser({ client: gh.client, iterations: FAST })).toEqual({ statut: 'faite', recus: 1, envoye: false });
    expect((await chantiers.get('c_autre'))?.titre).toBe('Contre');
    expect(gh.ecritures).toHaveLength(2);

    // Une nouveauté ici, pendant que l'autre en a une aussi : les deux se rejoignent.
    await autreAppareil(gh, async (d) => {
      await d.chantiers.put({ id: 'c_autre2', createdAt: 6, updatedAt: 6, titre: 'Service', sujet: 'service', statut: 'actif', priorite: 2, origine: 'moi', preuves: [], fiches: [] });
    });
    await notes.create({ day: '2026-12-18', kind: 'rapide', text: 'Service flottant', pipeline: { transcription: 'sans-objet', analyse: 'en-attente' } });
    expect(await synchroniser({ client: gh.client, iterations: FAST })).toEqual({ statut: 'faite', recus: 1, envoye: true });
    expect((await notes.all()).length).toBe(2);
  });

  it('n’écrase jamais la copie du Gist si la phrase ne l’ouvre pas', async () => {
    const gh = fauxGitHub();
    await saveKey('github', 'ghp_faux');
    await saveKey('sync', PHRASE);
    await synchroniser({ client: gh.client, iterations: FAST });
    const avant = JSON.stringify([...gh.gists.values()][0]);
    await saveKey('sync', 'une autre phrase');
    const r = await synchroniser({ client: gh.client, iterations: FAST });
    expect(r).toMatchObject({ statut: 'erreur', code: 'wrong-passphrase' });
    expect(JSON.stringify([...gh.gists.values()][0])).toBe(avant);
  });

  it('jeton refusé : message clair, rien de cassé', async () => {
    await saveKey('github', 'ghp_faux');
    await saveKey('sync', PHRASE);
    const refus: typeof fetch = async () => new Response('{"message":"Bad credentials"}', { status: 401 });
    const r = await synchroniser({ fetchImpl: refus, iterations: FAST });
    expect(r).toEqual({ statut: 'erreur', code: 'jeton', message: 'Jeton GitHub refusé ou expiré : crée-en un nouveau et recolle-le.' });
  });
});
