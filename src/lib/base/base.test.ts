import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../store/db';
import { joueursLabel, ligneFiche } from './labels';
import { chargerLot, urlMedia } from './load';
import { lirePack } from './pack';
import {
  RELECTURE_KEY,
  avisActuel,
  donnerAvis,
  progression,
  rapportRelecture,
  rechargerRelecture,
  relectureStore,
} from './relecture';

const FIXTURE = JSON.parse(readFileSync(new URL('../../../tests/e2e/fixtures/validation.json', import.meta.url), 'utf8')) as {
  fiches: Array<Record<string, unknown>>;
};

function reponse(body: string, status = 200, type = 'application/json'): Response {
  return new Response(body, { status, headers: { 'content-type': type } });
}

describe('packs de fiches', () => {
  it('lit le pack de test sans rien écarter', () => {
    const pack = lirePack(FIXTURE);
    expect(pack.fiches.map((f) => f.titre)).toEqual(['La manchette : un plateau stable', 'Dead bug', 'Le libéro : ses droits et ses limites']);
    expect(pack.ecartees).toBe(0);
    expect(pack.revue['f_d9gxw9ykx37gzg4n']?.fusion).toEqual(['dead bug (exercises-dataset)']);
  });

  it('écarte une fiche abîmée sans bloquer les autres', () => {
    const abime = { ...FIXTURE, fiches: [...FIXTURE.fiches, { id: 'pas-une-fiche', titre: 'x' }] };
    const pack = lirePack(abime);
    expect(pack.fiches).toHaveLength(3);
    expect(pack.ecartees).toBe(1);
    expect(() => lirePack({ format: 99 })).toThrow();
  });

  it('distingue un lot absent, abîmé ou prêt', async () => {
    expect((await chargerLot('validation', async () => reponse('', 404))).status).toBe('absent');
    expect((await chargerLot('validation', async () => reponse('<!doctype html>', 200, 'text/html'))).status).toBe('absent');
    expect((await chargerLot('validation', async () => reponse('{"format":1'))).status).toBe('erreur');
    expect((await chargerLot('validation', async () => Promise.reject(new TypeError('offline')))).status).toBe('erreur');
    const pret = await chargerLot('validation', async (url) => {
      expect(String(url)).toBe('/base/validation.json');
      return reponse(JSON.stringify(FIXTURE));
    });
    expect(pret.status === 'pret' && pret.pack.fiches.length).toBe(3);
  });

  it('sert les photos depuis l’app et laisse les liens complets', () => {
    expect(urlMedia('base/medias/f_x-0.jpg')).toBe('/base/medias/f_x-0.jpg');
    expect(urlMedia('https://exemple.org/a.jpg')).toBe('https://exemple.org/a.jpg');
  });

  it('résume une fiche en une ligne', () => {
    const [manchette, deadBug, libero] = lirePack(FIXTURE).fiches;
    expect(ligneFiche(deadBug!)).toBe('Exercice · Débutant · 5 min · Tapis');
    expect(ligneFiche(libero!)).toBe('Théorie · Débutant');
    expect(joueursLabel(manchette!.joueurs)).toBe('Seul ou plus');
    expect(joueursLabel({ min: 2, max: 4 })).toBe('2 à 4 joueurs');
    expect(joueursLabel({ min: 1, max: 1 })).toBe('Seul');
  });
});

describe('relecture du jeu de validation', () => {
  beforeEach(async () => {
    await db.kv.delete(RELECTURE_KEY);
    await rechargerRelecture();
  });

  it('enregistre un avis, le relit et le rapporte', async () => {
    const pack = lirePack(FIXTURE);
    const [manchette, deadBug] = pack.fiches;
    await donnerAvis(manchette!, { avis: 'a-revoir', problemes: ['vocabulaire', 'tags'], commentaire: 'On dit « contre ».\nEt pas bloc.' });
    await donnerAvis(deadBug!, { avis: 'juste', problemes: [] });

    expect(progression(pack, relectureStore.get())).toEqual({ relues: 2, justes: 1, aRevoir: 1, total: 3 });
    const texte = rapportRelecture(pack, relectureStore.get());
    expect(texte).toContain('Relues : 2 / 3 · Justes : 1 · À revoir : 1');
    expect(texte).toContain(
      '- La manchette : un plateau stable [Technique avec ballon] (f_aydn9bnpnqtxsdh4) : Vocabulaire volley, Infos (niveau, lieu, matériel…)',
    );
    expect(texte).toContain('  « On dit « contre ». / Et pas bloc. »');
    expect(texte).toContain('Justes :\n- Dead bug (f_d9gxw9ykx37gzg4n)');
    expect(texte).toContain('Pas encore relues : 1');

    // Relu depuis la base (après un redémarrage de l'app, par exemple).
    relectureStore.set({});
    await rechargerRelecture();
    expect(avisActuel(relectureStore.get(), manchette!)?.problemes).toEqual(['vocabulaire', 'tags']);
  });

  it('ne compte plus un avis donné sur une ancienne version de la fiche', async () => {
    const pack = lirePack(FIXTURE);
    const fiche = pack.fiches[0]!;
    await donnerAvis(fiche, { avis: 'juste', problemes: [] });
    expect(avisActuel(relectureStore.get(), fiche)?.avis).toBe('juste');
    expect(avisActuel(relectureStore.get(), { ...fiche, empreinte: 'refaite' })).toBeUndefined();
    await donnerAvis(fiche, undefined);
    expect(relectureStore.get()).toEqual({});
  });
});
