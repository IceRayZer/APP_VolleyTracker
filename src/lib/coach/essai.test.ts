import { describe, expect, it, vi } from 'vitest';
import type { CoachTour } from './coach';

vi.mock('./demander', () => ({
  repondre: vi.fn(async (question: string): Promise<CoachTour> => ({
    id: question,
    at: 0,
    question,
    reponse: 'Réponse.\n\nSuite.',
    exercices: question.includes('faute de position') ? [] : [{ ficheId: 'f_1', titre: 'Dead bug', pourquoi: 'Tronc.' }],
    ...(question.includes('20 minutes') ? { seance: { titre: 'Renfo', items: [{ ficheId: 'f_1', titre: 'Dead bug', dureeMin: 6 }] } } : {}),
    ...(question.includes('entorses') ? { sansIA: 'Quota atteint.' } : {}),
  })),
}));

const { bilanEssai, effacerEssai, essaiStore, lancerEssai, rapportEssai } = await import('./essai');

describe('essai du Coach', () => {
  it('pose les 20 questions et fait le bilan', async () => {
    effacerEssai();
    await lancerEssai(null, new AbortController().signal, { pauseMs: 0 });
    const { resultats, enCours } = essaiStore.get();
    expect(enCours).toBe(false);
    expect(resultats).toHaveLength(20);
    expect(bilanEssai(resultats)).toEqual({ utiles: 18, sansFiche: 1, sansIA: 1, seances: 1, total: 20 });
    const rapport = rapportEssai(resultats, 48);
    expect(rapport.split('\n')[0]).toBe('Essai du Coach : 18/20 réponses avec de vrais exercices, 1 séance(s) proposée(s), 48 fiches dans la base.');
    expect(rapport).toContain('À revoir : 1 sans fiche, 1 sans IA.');
    expect(rapport).toContain('   Réponse. Suite.');
    expect(rapport).toContain('   - Dead bug : Tronc.');
    expect(rapport).toContain('SANS FICHE');
  });

  it('s’arrête au signal et reprend où il en était', async () => {
    effacerEssai();
    const ctrl = new AbortController();
    const promesse = lancerEssai(null, ctrl.signal, { pauseMs: 50 });
    await vi.waitFor(() => expect(essaiStore.get().resultats.length).toBeGreaterThan(0));
    ctrl.abort();
    await promesse;
    const arret = essaiStore.get().resultats.length;
    expect(arret).toBeLessThan(20);
    await lancerEssai(null, new AbortController().signal, { pauseMs: 0 });
    expect(essaiStore.get().resultats.map((r) => r.question)).toHaveLength(20);
    expect(new Set(essaiStore.get().resultats.map((r) => r.question)).size).toBe(20);
  });
});
