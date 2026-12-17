import { describe, expect, it } from 'vitest';
import { profilSchema, type Seance } from '../data/schemas';
import { bornesMois, bornesSemaine, calculerSynthese, ceQuOnTeDit, frise, lignesRecapSemaine, phrasePriorite, recap, sante } from './calcul';
import { journalExemple } from './exemple';
import { dossierSynthese, empreinte, requeteSynthese } from './redaction';

const NOW = new Date(2026, 11, 17, 20, 0).getTime();
const TODAY = '2026-12-17';
const NOTES = journalExemple(NOW);

describe('Synthèse calculée sur 4 semaines d’exemple', () => {
  const s = calculerSynthese(NOTES, [], NOW);

  it('donne une seule priorité, en une phrase chiffrée', () => {
    expect(s.analysees).toBe(10);
    expect(s.trends.priorite).toBe('contre');
    expect(s.phrasePriorite).toBe('Ton contre revient 7 fois en 2 semaines, dont 7 comme une difficulté. C’est ta priorité n°1.');
    expect(s.trends.forces).toEqual(['reception']);
    expect(s.trends.rows.find((r) => r.sujet === 'reception')?.tendance).toBe('progresse');
  });

  it('dit quand ça recule, et accorde le sujet', () => {
    const row = { ...s.trends.rows.find((r) => r.sujet === 'contre')!, sujet: 'deplacements' as const, tendance: 'recule' as const };
    expect(phrasePriorite(row, { mentions: 4, difficultes: 3 })).toBe(
      'Tes déplacements reviennent 4 fois en 2 semaines, dont 3 comme une difficulté, et ça recule par rapport aux 2 semaines d’avant. C’est ta priorité n°1.',
    );
  });

  it('regroupe ce que disent le coach et les coéquipiers', () => {
    const contre = ceQuOnTeDit(NOTES, TODAY).find((d) => d.sujet === 'contre')!;
    expect(contre.locuteurs.sort()).toEqual(['coach', 'coequipier']);
    expect(contre.plusieurs).toBe(true);
    expect(contre.tuLeDisAussi).toBe(true);
    expect(contre.preuves[0]?.citation).toBe('Regarde la passeuse, puis l’attaquant.');
  });

  it('repère une douleur qui revient, la fatigue et la charge', () => {
    expect(s.sante.douleurs).toEqual([
      expect.objectContaining({ zone: 'épaule droite', fois: 2, intensiteMax: 5, revient: true, voirUnPro: false }),
    ]);
    const forte = sante([{ ...NOTES[9]!, contexte: { douleur: { zone: 'Le genou', intensite: 8 } } }], [], TODAY);
    expect(forte.douleurs[0]).toMatchObject({ zone: 'genou', voirUnPro: true });
    const seances = ['2026-12-14', '2026-12-15', '2026-12-16'].map((d, i) => ({ id: `se_${i}`, date: d, statut: 'faite', faiteLe: new Date(`${d}T18:00:00`).getTime() }) as Seance);
    expect(sante([], seances, TODAY).charge).toEqual({ cetteSemaine: 3, moyenneAvant: 0, lourde: true });
  });

  it('suit la confiance et l’humeur', () => {
    expect(s.mental.confiance).toEqual({ actuelle: 3.8, avant: 2.8 });
    expect(s.mental.serie.at(-1)).toEqual({ day: TODAY, confiance: 4, humeur: 4 });
    expect(s.mental.difficultes[0]?.citation).toBe('J’ai perdu mes moyens après deux erreurs de suite.');
  });

  it('fait le récap de la semaine en 5 lignes au plus', () => {
    expect(bornesSemaine(TODAY)).toEqual(['2026-12-14', '2026-12-20']);
    expect(lignesRecapSemaine(s.semaine)).toEqual([
      '2 notes et 2 jours de volley ou de séance.',
      'Ce qui a marché : service (1), communication (1), réception (1).',
      'Ce qui a coincé : contre (2).',
      'Priorité pour la semaine qui vient : contre.',
    ]);
  });

  it('fait le récap du mois, avec la progression par sujet', () => {
    const [du, au] = bornesMois(TODAY);
    expect([du, au]).toEqual(['2026-12-01', '2026-12-31']);
    const r = recap(NOTES, [], du, au, TODAY);
    expect(r.matchs).toEqual({ joues: 1, victoires: 1, defaites: 0 });
    expect(r.evolution.find((e) => e.sujet === 'reception')).toEqual({ sujet: 'reception', avant: -1, apres: 0.67, mentions: 6 });
    expect(r.prioriteSuivante).toBe('contre');
    expect(lignesRecapSemaine(r, 'mois').at(-1)).toBe('Priorité pour le mois qui vient : contre.');
  });

  it('dessine la frise de la saison', () => {
    const f = frise(NOTES, TODAY, 3);
    expect(f.mois).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(f.lignes[0]?.sujet).toBe('reception');
    expect(f.lignes[0]?.cases.map((c) => c.score)).toEqual([null, -1, 0.67]);
  });
});

describe('rédaction par l’IA', () => {
  const s = calculerSynthese(NOTES, [], NOW);
  const dossier = dossierSynthese(s, profilSchema.parse({ presentation: 'Je joue le mardi.' }));

  it('envoie seulement les chiffres et les phrases du journal', () => {
    expect(dossier).toContain('PRIORITÉ N°1 : Ton contre revient 7 fois');
    expect(dossier).toContain('« Regarde la passeuse, puis l’attaquant. » (2026-12-12)');
    expect(dossier.startsWith('Joueur loisir en salle')).toBe(true);
    expect(dossier).toContain('douleur épaule droite : 2 fois en 4 semaines, intensité max 5/10');
    expect(dossier).toContain('Je joue le mardi.');
    const req = requeteSynthese(dossier);
    expect(req.task).toBe('synthese');
    expect(req.json?.schema).not.toHaveProperty('$schema');
  });

  it('ne refait la synthèse que si le journal a changé', () => {
    expect(empreinte(dossier)).toBe(empreinte(dossier));
    expect(empreinte(dossier)).not.toBe(empreinte(`${dossier} `));
    expect(empreinte(dossier)).toMatch(/^1-[0-9a-z]+$/);
  });
});
