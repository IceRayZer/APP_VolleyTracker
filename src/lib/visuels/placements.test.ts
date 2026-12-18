import { describe, expect, it } from 'vitest';
import { FORMATS, MOMENTS, miroir, ombreContre, ouEst, placement, placementsDu, PLACEMENTS, prolonger, quiVaOu } from './placements';

describe('galerie des placements', () => {
  it('chaque format a au moins une réception et une défense, avec des identifiants uniques', () => {
    expect(new Set(PLACEMENTS.map((p) => p.id)).size).toBe(PLACEMENTS.length);
    for (const f of FORMATS) {
      const moments = new Set(placementsDu(f).map((p) => p.moment));
      expect(moments.has('reception'), f).toBe(true);
      expect(moments.has('defense'), f).toBe(true);
    }
    for (const p of PLACEMENTS) expect(MOMENTS).toContain(p.moment);
  });

  it('chaque situation a le bon nombre de joueurs, sur le terrain, avec ses explications', () => {
    for (const pl of PLACEMENTS) {
      expect(new Set(pl.variantes.map((v) => v.id)).size, pl.id).toBe(pl.variantes.length);
      for (const v of pl.variantes) {
        const ou = `${pl.id}/${v.id}`;
        expect(v.pions, ou).toHaveLength(Number(pl.format));
        expect(new Set(v.pions.map((j) => j.id)).size, ou).toBe(v.pions.length);
        for (const j of v.pions) {
          expect(j.x, `${ou} ${j.id}`).toBeGreaterThanOrEqual(0);
          expect(j.x, `${ou} ${j.id}`).toBeLessThanOrEqual(9);
          expect(j.y, `${ou} ${j.id}`).toBeGreaterThan(0);
          expect(j.y, `${ou} ${j.id}`).toBeLessThanOrEqual(9);
        }
        expect(v.adversaire.y, ou).toBeLessThan(0);
        expect(v.points.length, ou).toBeGreaterThanOrEqual(2);
        for (const z of v.zones ?? []) {
          expect(v.pions.map((j) => j.id), ou).toContain(z.pion);
          for (const [x, y] of z.points) {
            expect(x >= 0 && x <= 9 && y >= 0 && y <= 9, `${ou} zone ${z.pion}`).toBe(true);
          }
        }
        if (v.contre) {
          expect(v.contre[0], ou).toBeLessThan(v.contre[1]);
          // Un joueur au moins saute au contre, au filet, devant ses mains.
          expect(v.pions.some((j) => j.y < 1.2 && j.x >= v.contre![0] && j.x <= v.contre![1]), ou).toBe(true);
        }
      }
    }
  });

  it('reprend les six schémas du club en 6 contre 6', () => {
    expect(placement('r6-base')?.variantes[0]?.pions.map((j) => j.etiquette).sort()).toEqual(['Lib', 'P', 'Po', 'R4', 'R4', 'R4']);
    expect(placement('r6-w')?.vue).toBe('demi');
    expect(placement('d6-attaque-4')?.variantes.map((v) => v.label)).toEqual(['Contre ligne', 'Contre diagonale']);
    expect(placement('d6-central')).toBeDefined();
    expect(placement('d6-arriere')?.variantes[0]?.adversaire.y).toBeLessThan(-3);
  });

  it('côté droit : le même placement en miroir, le passeur au contre avec le central', () => {
    const gauche = placement('d6-attaque-4')!.variantes[0]!;
    const droite = placement('d6-attaque-2')!.variantes[0]!;
    const contre = droite.pions.filter((j) => j.y < 1.2 && j.x > 6).map((j) => j.etiquette).sort();
    expect(contre).toEqual(['C', 'P']);
    expect(droite.adversaire.x).toBeCloseTo(9 - gauche.adversaire.x);
    expect(droite.contre).toEqual([9 - gauche.contre![1], 9 - gauche.contre![0]]);
    // Deux miroirs ramènent au départ.
    const retour = miroir(miroir(gauche, 'x', 'x'), 'y', 'y');
    expect(retour.pions.map((j) => [j.x, j.y])).toEqual(gauche.pions.map((j) => [j.x, j.y]));
  });

  it('dessine l’ombre du contre qui s’élargit derrière les mains', () => {
    expect(prolonger([0, -2], [1, 0], 8)).toEqual([5, 8]);
    const ombre = ombreContre([0.5, -2], [0.15, 2.05], 9);
    expect(ombre[0]).toEqual([0.15, 0]);
    expect(ombre[1]).toEqual([2.05, 0]);
    expect(ombre[2]![0] - ombre[3]![0]).toBeGreaterThan(2.05 - 0.15);
  });

  it('dit en mots qui va où, du filet vers le fond', () => {
    expect(ouEst({ x: 1, y: 0.8 })).toBe('à gauche, au filet');
    expect(ouEst({ x: 4.5, y: 8 })).toBe('au centre, au fond');
    const lignes = quiVaOu(placement('r6-w')!.variantes[0]!);
    expect(lignes[0]).toBe('P (passeur) : au centre, au filet');
    expect(lignes.at(-1)).toBe('R4 (réceptionneur-attaquant) : à droite, au fond');
    expect(quiVaOu(placement('d6-attaque-4')!.variantes[0]!).at(-1)).toBe('R4 (réceptionneur-attaquant) : à droite, au milieu');
    // Deux joueurs ne sont jamais décrits pareil.
    for (const pl of PLACEMENTS) {
      for (const v of pl.variantes) {
        const l = quiVaOu(v);
        expect(new Set(l).size, `${pl.id}/${v.id} : ${l.join(' | ')}`).toBe(l.length);
      }
    }
  });
});
