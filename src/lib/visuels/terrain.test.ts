import { describe, expect, it } from 'vitest';
import { explication, fautesDePosition, nomRotation, positions, rendreReglementaire, SYSTEMES, zoneApres, type Contexte, type Phase } from './terrain';

const CONTEXTES: Contexte[] = ['ils-servent', 'on-sert'];
const PHASES: Phase[] = ['avant', 'apres'];

describe('terrain et rotations', () => {
  it('fait tourner les joueurs dans le sens des aiguilles d’une montre', () => {
    expect(zoneApres(1, 1)).toBe(6);
    expect(zoneApres(2, 1)).toBe(1);
    expect(zoneApres(1, 6)).toBe(1);
    expect(nomRotation('5-1', 0)).toBe('Passeur en 1');
    expect(nomRotation('5-1', 1)).toBe('Passeur en 6');
  });

  it('respecte la règle de position au service, dans tous les systèmes et toutes les rotations', () => {
    for (const systeme of SYSTEMES) {
      for (let r = 0; r < 6; r += 1) {
        for (const contexte of CONTEXTES) {
          const j = positions(systeme, r, contexte, 'avant');
          expect(fautesDePosition(j), `${systeme}, rotation ${r}, ${contexte}`).toEqual([]);
        }
      }
    }
  });

  it('garde tout le monde sur le terrain, sauf le serveur', () => {
    for (const systeme of SYSTEMES) {
      for (let r = 0; r < 6; r += 1) {
        for (const contexte of CONTEXTES) {
          for (const phase of PHASES) {
            for (const j of positions(systeme, r, contexte, phase)) {
              if (j.sert) {
                expect(j.y).toBeGreaterThan(9);
                continue;
              }
              expect(j.x).toBeGreaterThanOrEqual(0);
              expect(j.x).toBeLessThanOrEqual(9);
              expect(j.y).toBeGreaterThanOrEqual(0);
              expect(j.y).toBeLessThanOrEqual(9);
            }
          }
        }
      }
    }
  });

  it('a un seul passeur et, en 5-1, un libéro toujours derrière', () => {
    for (let r = 0; r < 6; r += 1) {
      const j = positions('5-1', r, 'ils-servent', 'avant');
      expect(j.filter((x) => x.passe)).toHaveLength(1);
      const libero = j.filter((x) => x.role === 'libero');
      expect(libero).toHaveLength(1);
      expect([1, 5, 6]).toContain(libero[0]?.zone);
      expect(positions('loisir', r, 'ils-servent', 'avant').find((x) => x.passe)?.zone).toBe(3);
      const quatreDeux = positions('4-2', r, 'ils-servent', 'avant').find((x) => x.passe);
      expect([2, 3, 4]).toContain(quatreDeux?.zone);
    }
  });

  it('repère les fautes de position et sait les corriger', () => {
    const faute = [
      { zone: 4 as const, x: 1, y: 7, sert: false },
      { zone: 5 as const, x: 1, y: 6, sert: false },
      { zone: 3 as const, x: 0.5, y: 1, sert: false },
    ];
    expect(fautesDePosition(faute)).toHaveLength(2);
    expect(fautesDePosition(rendreReglementaire(faute))).toEqual([]);
  });

  it('explique chaque image', () => {
    for (const s of SYSTEMES) for (const c of CONTEXTES) for (const p of PHASES) expect(explication(s, c, p).length).toBeGreaterThan(40);
  });
});
