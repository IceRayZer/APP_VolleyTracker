import { describe, expect, it } from 'vitest';
import type { Fiche, Seance } from '../data/schemas';
import {
  allerA,
  construireEtapes,
  demarrer,
  dureeParlee,
  exercicesFinis,
  formatDuree,
  formatMinuteur,
  indexDeReprise,
  lireDuree,
  pause,
  reprendre,
  restantMs,
} from './deroule';

describe('durées écrites dans les fiches', () => {
  it.each([
    ['30 s', 30],
    ['45 secondes', 45],
    ['1 min 30', 90],
    ['1 min 30 s', 90],
    ['2 minutes', 120],
    ['30-45 s', 30],
    ['1,5 min', 90],
    ['60', 60],
    ['20 s par côté', 20],
  ])('%s → %i s', (texte, s) => expect(lireDuree(texte)).toBe(s));

  it.each(['8 par côté', '', 'jusqu’à la fatigue', '3 séries'])('%s → rien', (texte) => expect(lireDuree(texte)).toBeUndefined());

  it('affiche et dit les durées', () => {
    expect(formatDuree(45)).toBe('45 s');
    expect(formatDuree(90)).toBe('1 min 30');
    expect(formatDuree(120)).toBe('2 min');
    expect(formatMinuteur(65_000)).toBe('1:05');
    expect(formatMinuteur(8_200)).toBe('0:09');
    expect(dureeParlee(45)).toBe('45 secondes');
    expect(dureeParlee(90)).toBe('1 minute 30');
    expect(dureeParlee(120)).toBe('2 minutes');
  });
});

const fiche = (id: string, extra: Partial<Fiche>): Fiche => ({ id, titre: id, pointsCles: [], etapes: [], ...extra }) as Fiche;

const SEANCE: Pick<Seance, 'blocs'> = {
  blocs: [
    {
      titre: 'Bloc',
      items: [
        { ficheId: 'f_a', titre: 'Dead bug', dosage: { series: 3, repetitions: '8 par côté', repos: '45 s' }, fait: false },
        { ficheId: 'f_b', titre: 'Gainage', dosage: { series: 2, duree: '30 s' }, fait: false },
        { ficheId: 'f_c', titre: 'Manchette contre un mur', dureeMin: 5, fait: false },
        { ficheId: 'f_d', titre: 'Étirements', fait: false },
      ],
    },
  ],
};

describe('déroulé d’une séance', () => {
  const fiches = new Map([['f_a', fiche('f_a', { titre: 'Dead bug', pointsCles: ['Dos collé au sol.', 'Expire en tendant.'] })]]);
  const etapes = construireEtapes(SEANCE, fiches);

  it('enchaîne présentation, séries, repos et fin', () => {
    expect(etapes.map((e) => `${e.type}:${e.libelle}:${e.consigne}:${e.dureeS ?? '-'}`)).toEqual([
      'intro:Exercice 1 sur 4:3 séries de 8 par côté:-',
      'effort:Série 1 sur 3:8 par côté:-',
      'repos:Repos:Ensuite : série 2 sur 3:45',
      'effort:Série 2 sur 3:8 par côté:-',
      'repos:Repos:Ensuite : série 3 sur 3:45',
      'effort:Série 3 sur 3:8 par côté:-',
      'intro:Exercice 2 sur 4:2 séries de 30 s:-',
      'effort:Série 1 sur 2:30 s:30',
      'repos:Repos:Ensuite : série 2 sur 2:30',
      'effort:Série 2 sur 2:30 s:30',
      'intro:Exercice 3 sur 4:5 minutes:-',
      'effort:À toi:5 min:300',
      'intro:Exercice 4 sur 4:À ton rythme:-',
      'effort:À toi:À ton rythme:-',
      'fin:Bravo::-',
    ]);
    expect(etapes[0]!.annonce).toBe('Dead bug. 3 séries de 8 par côté. Dos collé au sol. Touche Suivant quand tu es prêt.');
    expect(etapes[2]!.annonce).toBe('Repos, 45 secondes.');
    expect(etapes[0]!.points).toEqual(['Dos collé au sol.', 'Expire en tendant.']);
  });

  it('compte le temps, avec les pauses', () => {
    const repos = etapes[2]!;
    let c = demarrer(2, 1000);
    expect(restantMs(repos, c, 11_000)).toBe(35_000);
    c = pause(c, 11_000);
    expect(restantMs(repos, c, 99_000)).toBe(35_000);
    c = reprendre(c, 99_000);
    expect(restantMs(repos, c, 134_000)).toBe(0);
    expect(restantMs(etapes[1]!, c, 0)).toBeNull();
    expect(allerA(99, etapes, 5).index).toBe(etapes.length - 1);
  });

  it('sait quels exercices sont finis et où reprendre', () => {
    expect(exercicesFinis(etapes, 5, 6)).toEqual([0]);
    expect(exercicesFinis(etapes, 0, 5)).toEqual([]);
    expect(exercicesFinis(etapes, 9, 15)).toEqual([1, 2, 3]);
    expect(exercicesFinis(etapes, 6, 3)).toEqual([]);
    const reprise = { blocs: [{ titre: 'B', items: SEANCE.blocs[0]!.items.map((it, i) => ({ ...it, fait: i < 2 })) }] };
    expect(indexDeReprise(etapes, reprise)).toBe(10);
    expect(indexDeReprise(etapes, SEANCE)).toBe(0);
  });
});
