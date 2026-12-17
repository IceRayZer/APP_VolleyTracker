import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cosinus, encoderVecteur, normaliser } from '../ai/embeddings';
import { deleteKey, saveKey } from '../store/secrets';
import { chargerBase, reunir } from './load';
import { lirePack } from './pack';
import { analyser, rechercherMots, rechercherSens } from './recherche';

const FIXTURE_TEXTE = readFileSync(new URL('../../../tests/e2e/fixtures/validation.json', import.meta.url), 'utf8');
const PACK = lirePack(JSON.parse(FIXTURE_TEXTE));
const [MANCHETTE, DEAD_BUG, LIBERO] = PACK.fiches;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('recherche par les mots', () => {
  it('ignore accents, pluriels et mots vides, et connaît les synonymes', () => {
    expect(analyser('Les épaules')[0]?.variantes).toContain('deltoide');
    expect(analyser('les manchettes').map((t) => t.mot)).toEqual(['manchettes']);
    expect(analyser('bloc')[0]?.sujet).toBe('contre');
  });

  it('trouve une fiche par un synonyme du corps', () => {
    expect(rechercherMots(PACK.fiches, 'abdos').fiches).toEqual([DEAD_BUG]);
  });

  it('classe d’abord les fiches qui ont le mot dans leur titre', () => {
    const res = rechercherMots(PACK.fiches, 'réception');
    expect(res.fiches.length).toBeGreaterThanOrEqual(2);
    expect(res.partiel).toBe(false);
    expect(rechercherMots(PACK.fiches, 'libéro').fiches[0]).toBe(LIBERO);
    expect(rechercherMots(PACK.fiches, 'manchettes').fiches[0]).toBe(MANCHETTE);
  });

  it('montre les fiches les plus proches quand aucune ne contient tous les mots', () => {
    const res = rechercherMots(PACK.fiches, 'manchette abdos');
    expect(res.partiel).toBe(true);
    expect(res.fiches).toContain(MANCHETTE);
    expect(res.fiches).toContain(DEAD_BUG);
  });

  it('rend tout quand la recherche est vide', () => {
    expect(rechercherMots(PACK.fiches, '  ').fiches).toHaveLength(3);
  });
});

describe('base complète', () => {
  it('réunit les packs sans doublon', () => {
    const renfo = { ...PACK, lot: 'renfo', fiches: [DEAD_BUG!] };
    const base = reunir([PACK, renfo], undefined);
    expect(base.fiches).toHaveLength(3);
    // Sans pack par domaine, le jeu de validation tient lieu de base.
    expect(reunir([], PACK).fiches).toHaveLength(3);
  });

  it('lit le sommaire puis chaque pack, le jeu de validation à part', async () => {
    const renfo = { ...JSON.parse(FIXTURE_TEXTE), lot: 'renfo' };
    const fetchImpl = (async (url: string) => {
      if (url.endsWith('index.json')) {
        return json({
          format: 1,
          genereLe: '2026-12-17T10:00:00.000Z',
          packs: [
            { lot: 'validation', fiches: 3, consignes: 1, genereLe: '2026-12-17T10:00:00.000Z', vecteurs: false },
            { lot: 'renfo', fiches: 3, consignes: 1, genereLe: '2026-12-17T10:00:00.000Z', vecteurs: true },
          ],
        });
      }
      if (url.endsWith('validation.json')) return json(JSON.parse(FIXTURE_TEXTE));
      if (url.endsWith('renfo.json')) return json(renfo);
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const etat = await chargerBase(fetchImpl);
    expect(etat.status).toBe('pret');
    if (etat.status !== 'pret') return;
    expect(etat.base.packs.map((p) => p.lot)).toEqual(['renfo']);
    expect(etat.base.validation?.lot).toBe('validation');
    expect(etat.base.vecteurs).toEqual(['renfo']);
  });

  it('sans sommaire, se contente du jeu de validation', async () => {
    const fetchImpl = (async (url: string) =>
      url.endsWith('validation.json') ? json(JSON.parse(FIXTURE_TEXTE)) : new Response('<html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch;
    const etat = await chargerBase(fetchImpl);
    expect(etat.status === 'pret' && etat.base.packs.length === 0 && etat.base.fiches.length === 3).toBe(true);
  });
});

describe('recherche par le sens', () => {
  it('calcule la proximité entre la question et une fiche', () => {
    const q = normaliser(Float32Array.from([1, 0, 0]));
    expect(cosinus(q, Int8Array.from([127, 0, 0]))).toBeCloseTo(1);
    expect(cosinus(q, Int8Array.from([0, 127, 0]))).toBeCloseTo(0);
  });

  it('demande la clé Gemini quand elle manque', async () => {
    await deleteKey('gemini');
    expect((await rechercherSens({ fiches: PACK.fiches, lots: ['validation'], requete: 'mal au dos' })).status).toBe('sans-cle');
    expect((await rechercherSens({ fiches: PACK.fiches, lots: ['validation'], requete: 'ab' })).status).toBe('inactif');
  });

  it('classe les fiches par proximité de sens', async () => {
    await saveKey('gemini', 'AIzaSyCleDeTest1234');
    const vec = (v: number[]) => encoderVecteur(normaliser(Float32Array.from(v)));
    const fichier = {
      format: 1,
      lot: 'sens-test',
      modele: 'gemini-embedding-001',
      dimension: 3,
      vecteurs: {
        [MANCHETTE!.id]: { e: 'a', v: vec([0, 1, 0]) },
        [DEAD_BUG!.id]: { e: 'b', v: vec([1, 0.1, 0]) },
        [LIBERO!.id]: { e: 'c', v: vec([0, 0, 1]) },
      },
    };
    const appels: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      appels.push(url);
      expect(String(init?.body)).toContain('RETRIEVAL_QUERY');
      return json({ embeddings: [{ values: [1, 0, 0] }] });
    });
    const fetchVecteurs = (async () => json(fichier)) as typeof fetch;
    const res = await rechercherSens({ fiches: PACK.fiches, lots: ['sens-test'], requete: 'gainage du tronc', fetchImpl: fetchVecteurs });
    expect(res.status).toBe('pret');
    if (res.status !== 'pret') return;
    expect(res.resultats[0]?.fiche).toBe(DEAD_BUG);
    expect(appels[0]).toContain('gemini-embedding-001:batchEmbedContents');
    await deleteKey('gemini');
  });
});
