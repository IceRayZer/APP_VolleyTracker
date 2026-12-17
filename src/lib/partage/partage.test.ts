import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import type { Recap } from '../synthese/calcul';
import { cheminQr, lienApp } from './invitation';
import { contenuRecap, periodeEnClair } from './recap';

/** Redessine le tracé du QR code en pixels, puis le fait lire par un vrai lecteur (jsQR). */
function lireQr(texte: string): string | null {
  const { taille, d } = cheminQr(texte);
  const px = 4;
  const cote = taille * px;
  const rgba = new Uint8ClampedArray(cote * cote * 4).fill(255);
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x, y, n] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let i = 0; i < n * px; i += 1) {
      for (let j = 0; j < px; j += 1) {
        const o = ((y * px + j) * cote + (x * px + i)) * 4;
        rgba[o] = rgba[o + 1] = rgba[o + 2] = 0;
      }
    }
  }
  return jsQR(rgba, cote, cote)?.data ?? null;
}

const RECAP: Recap = {
  du: '2026-12-14',
  au: '2026-12-20',
  notes: 4,
  seances: 3,
  matchs: { joues: 1, victoires: 1, defaites: 0 },
  reussites: [
    { sujet: 'service', fois: 3 },
    { sujet: 'passe', fois: 1 },
  ],
  difficultes: [{ sujet: 'reception', fois: 2 }],
  evolution: [],
  prioriteSuivante: 'reception',
};

describe('inviter un ami', () => {
  it('donne l’adresse publique de l’app', () => {
    expect(lienApp('https://icerayzer.github.io', '/APP_VolleyTracker/')).toBe('https://icerayzer.github.io/APP_VolleyTracker/');
    expect(lienApp('http://localhost:4173', '/APP_VolleyTracker/')).toBe('http://localhost:4173/APP_VolleyTracker/');
  });

  it('le QR code se lit et redonne exactement le lien', () => {
    const lien = 'https://icerayzer.github.io/APP_VolleyTracker/';
    expect(lireQr(lien)).toBe(lien);
    const { taille } = cheminQr(lien);
    expect((taille - 8 - 17) % 4).toBe(0); // version entière, marge de 4 modules de chaque côté
    expect(cheminQr(lien).d.startsWith('M4 4h7')).toBe(true); // repère du coin en haut à gauche
  });
});

describe('partager mon récap', () => {
  it('écrit la période en clair', () => {
    expect(periodeEnClair('2026-12-14', '2026-12-20', 'semaine')).toBe('du 14 au 20 décembre 2026');
    expect(periodeEnClair('2026-11-30', '2026-12-06', 'semaine')).toBe('du 30 novembre au 6 décembre 2026');
    expect(periodeEnClair('2026-12-28', '2027-01-03', 'semaine')).toBe('du 28 décembre 2026 au 3 janvier 2027');
    expect(periodeEnClair('2026-12-01', '2026-12-31', 'mois')).toBe('décembre 2026');
  });

  it('ne garde que des chiffres et des sujets', () => {
    const c = contenuRecap(RECAP, 'semaine');
    expect(c).toMatchObject({
      titre: 'Ma semaine de volley',
      periode: 'du 14 au 20 décembre 2026',
      marche: ['Service', 'Passe'],
      coince: ['Réception'],
      priorite: 'Réception',
      vide: false,
      nomFichier: 'volleytracker-semaine-2026-12-14.png',
    });
    expect(c.tuiles).toEqual([
      { nom: 'Jours de volley', valeur: '3' },
      { nom: 'Notes', valeur: '4' },
      { nom: 'Match', valeur: '1', detail: '1 gagné' },
    ]);
    const vide = contenuRecap({ ...RECAP, notes: 0, seances: 0, reussites: [], difficultes: [], prioriteSuivante: null, matchs: { joues: 0, victoires: 0, defaites: 0 } }, 'mois');
    expect(vide).toMatchObject({ titre: 'Mon mois de volley', vide: true, priorite: null });
    expect(vide.tuiles[2]).toEqual({ nom: 'Match', valeur: '0' });
  });
});
