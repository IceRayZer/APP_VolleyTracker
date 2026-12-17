import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lirePack } from '../base/pack';
import type { Fiche } from '../data/schemas';
import { postureDepuisTexte, visuelsPourFiche } from './choix';
import { interpoler, POSTURE_IDS, POSTURES, tete } from './postures';
import { regionsDesMuscles } from './silhouette';

const PACK = lirePack(JSON.parse(readFileSync(new URL('../../../tests/e2e/fixtures/validation.json', import.meta.url), 'utf8')));
const [MANCHETTE, DEAD_BUG, LIBERO] = PACK.fiches as [Fiche, Fiche, Fiche];

describe('silhouette', () => {
  it('place les muscles des fiches sur le corps', () => {
    expect(regionsDesMuscles(['Abdominaux', 'obliques']).regions).toEqual(['abdominaux', 'obliques']);
    expect(regionsDesMuscles(['coiffe des rotateurs de l’épaule']).regions).toEqual(['coiffe']);
    expect(regionsDesMuscles(['triceps sural']).regions).toEqual(['mollets']);
    expect(regionsDesMuscles(['quadriceps', 'Ischio-jambiers', 'grand fessier', 'hamstrings']).regions).toEqual(['quadriceps', 'fessiers', 'ischios']);
    expect(regionsDesMuscles(['diaphragme']).inconnus).toEqual(['diaphragme']);
  });
});

describe('postures', () => {
  it('a au moins deux images par geste, chacune avec sa légende', () => {
    for (const id of POSTURE_IDS) {
      const p = POSTURES[id];
      expect(p.images.length, id).toBeGreaterThanOrEqual(2);
      for (const i of p.images) expect(i.legende.length).toBeGreaterThan(20);
    }
  });

  it('passe d’une image à l’autre en douceur', () => {
    const [a, b] = POSTURES.manchette.images;
    const milieu = interpoler(a!.pose, b!.pose, 0.5);
    expect(milieu.mainA[0]).toBeGreaterThan(a!.pose.mainA[0]);
    expect(milieu.mainA[0]).toBeLessThan(b!.pose.mainA[0]);
    expect(interpoler(a!.pose, b!.pose, 1).mainA).toEqual(b!.pose.mainA);
    expect(tete(a!.pose)[1]).toBeLessThan(a!.pose.cou[1]);
  });

  it('reconnaît le geste dans un texte', () => {
    expect(postureDepuisTexte('la manchette en reception')).toBe('manchette');
    expect(postureDepuisTexte('service par en dessous')).toBe('service-bas');
    expect(postureDepuisTexte('service flottant')).toBe('service-haut');
    expect(postureDepuisTexte('le contre a deux')).toBe('contre');
  });
});

describe('schéma de chaque fiche', () => {
  it('posture pour la technique, silhouette pour le physique', () => {
    expect(visuelsPourFiche(MANCHETTE)).toEqual([{ kind: 'posture', id: 'manchette' }]);
    expect(visuelsPourFiche(DEAD_BUG)).toEqual([{ kind: 'silhouette', muscles: DEAD_BUG.muscles }]);
  });

  it('chaque fiche de placement s’ouvre sur son terrain', () => {
    const cinqUn: Fiche = { ...LIBERO, domaine: 'placement', titre: 'Le système 5-1 en réception', resume: 'Un seul passeur, trois réceptionneurs : qui reçoit dans chaque rotation.' };
    expect(visuelsPourFiche(cinqUn)).toEqual([{ kind: 'terrain', systeme: '5-1', contexte: 'ils-servent', phase: 'avant', regle: false, choixSysteme: false }]);
    const faute: Fiche = { ...LIBERO, domaine: 'placement', titre: 'La faute de position', resume: 'L’ordre de rotation à respecter au moment du service.' };
    expect(visuelsPourFiche(faute)[0]).toMatchObject({ kind: 'terrain', systeme: 'loisir', regle: true, phase: 'avant', choixSysteme: true });
    const couverture: Fiche = { ...LIBERO, domaine: 'placement', titre: 'La couverture de l’attaque', resume: 'Après la passe, ceux qui n’attaquent pas couvrent l’attaquant.' };
    expect(visuelsPourFiche(couverture)[0]).toMatchObject({ kind: 'terrain', phase: 'apres' });
  });

  it('suit le schéma demandé par la fiche', () => {
    const demande: Fiche = { ...MANCHETTE, medias: [{ kind: 'schema', ref: 'posture/defense' }] };
    expect(visuelsPourFiche(demande)).toEqual([{ kind: 'posture', id: 'defense' }]);
  });
});
