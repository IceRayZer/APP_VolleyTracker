import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { lirePack } from '../base/pack';
import { profilSchema } from '../data/schemas';
import { db } from '../store/db';
import { profilEnClair } from '../store/profil';
import {
  ajouterTour,
  candidatsPourQuestion,
  chargerCoach,
  coachHistoriqueSchema,
  coachHistoriqueStrictSchema,
  coachStore,
  construireRequeteCoach,
  effacerConversation,
  ficheEnLigne,
  modifierTour,
  QUESTIONS_TYPES,
  rechargerCoach,
  seanceDepuisTour,
  tourDepuisIA,
  tourSansIA,
  type CoachIA,
} from './coach';

const PACK = lirePack(JSON.parse(readFileSync(new URL('../../../tests/e2e/fixtures/validation.json', import.meta.url), 'utf8')));
const [MANCHETTE, DEAD_BUG, LIBERO] = PACK.fiches as [(typeof PACK.fiches)[number], (typeof PACK.fiches)[number], (typeof PACK.fiches)[number]];
const PROFIL = profilSchema.parse({ presentation: 'Je veux progresser en réception.', depuis: 'l’an dernier' });

function ia(partiel: Partial<CoachIA>): CoachIA {
  return {
    reponse: 'Travaille ta plateforme.\n\nGarde les bras tendus.',
    exercices: [],
    seance: { proposer: false, titre: '', items: [] },
    relance: '',
    ...partiel,
  };
}

describe('fiches proposées à l’IA', () => {
  it('trouve les fiches par les mots, sans doublon', async () => {
    const { fiches, parLeSens } = await candidatsPourQuestion({ fiches: PACK.fiches, question: 'Je rate mes manchettes', lotsVecteurs: [] });
    expect(fiches[0]).toBe(MANCHETTE);
    expect(new Set(fiches).size).toBe(fiches.length);
    expect(parLeSens).toBe(false);
  });

  it('décrit chaque fiche en une ligne avec son identifiant', () => {
    const ligne = ficheEnLigne(DEAD_BUG);
    expect(ligne.startsWith(`- [${DEAD_BUG.id}] Dead bug (`)).toBe(true);
    expect(ligne).toContain('3 séries');
    expect(ligne).toContain('8 par côté');
  });

  it('envoie la question, les fiches, le profil et les derniers échanges', () => {
    const historique = [
      tourSansIA({ id: 'a', at: 1, question: 'hors ligne', candidats: [], raison: 'Hors ligne.' }),
      tourDepuisIA({ id: 'b', at: 2, question: 'Avant', ia: ia({ reponse: 'Réponse d’avant' }), candidats: [] }),
    ];
    const req = construireRequeteCoach({ question: 'Et pour la réception ?', candidats: [MANCHETTE], profil: PROFIL, historique });
    expect(req.task).toBe('coach');
    expect(req.system).toContain('Je veux progresser en réception.');
    expect(req.system).toContain('sans poste fixe');
    // Les réponses sans IA ne servent pas de contexte.
    expect(req.messages.map((m) => m.text)).toEqual(['Avant', 'Réponse d’avant', expect.stringContaining(`[${MANCHETTE.id}]`)]);
    expect(req.json?.schema).not.toHaveProperty('$schema');
  });

  it('dit à l’IA quand aucune fiche ne correspond', () => {
    const req = construireRequeteCoach({ question: 'Quel temps fera-t-il ?', candidats: [], profil: PROFIL, historique: [] });
    expect(req.messages.at(-1)?.text).toContain('aucune fiche ne correspond');
  });

  it('résume le profil en clair', () => {
    expect(profilEnClair(PROFIL)).toBe(
      'Joueur loisir en salle, niveau débutant, joue depuis l’an dernier, sans poste fixe (veut connaître tous les postes). Il se présente ainsi : « Je veux progresser en réception. »',
    );
    expect(profilEnClair(profilSchema.parse({ postes: ['libero'], niveau: 'avance' }))).toContain('postes : libéro');
  });
});

describe('réponse du Coach', () => {
  it('écarte les fiches inventées et les doublons', () => {
    const tour = tourDepuisIA({
      id: 't',
      at: 3,
      question: '  Manchette ?  ',
      candidats: [MANCHETTE, DEAD_BUG],
      ia: ia({
        exercices: [
          { ficheId: MANCHETTE.id, pourquoi: ' Pour la plateforme. ' },
          { ficheId: 'f_invente', pourquoi: 'N’existe pas.' },
          { ficheId: MANCHETTE.id, pourquoi: 'Encore.' },
          { ficheId: LIBERO.id, pourquoi: 'Pas dans la liste envoyée.' },
        ],
        relance: ' As-tu un ballon ? ',
      }),
    });
    expect(tour.question).toBe('Manchette ?');
    expect(tour.exercices).toEqual([{ ficheId: MANCHETTE.id, titre: MANCHETTE.titre, pourquoi: 'Pour la plateforme.' }]);
    expect(tour.relance).toBe('As-tu un ballon ?');
    expect(tour.seance).toBeUndefined();
  });

  it('garde la séance proposée et la rend prête à enregistrer', () => {
    const tour = tourDepuisIA({
      id: 't',
      at: 3,
      question: '20 minutes de gainage',
      candidats: [DEAD_BUG],
      ia: ia({
        seance: {
          proposer: true,
          titre: '',
          items: [
            { ficheId: DEAD_BUG.id, dureeMin: 6.4, series: 3, repetitions: '8 par côté', duree: '' },
            { ficheId: 'f_invente', dureeMin: 5, series: 0, repetitions: '', duree: '' },
          ],
        },
      }),
    });
    expect(tour.seance).toEqual({ titre: 'Séance du Coach', items: [{ ficheId: DEAD_BUG.id, titre: 'Dead bug', dureeMin: 6, series: 3, repetitions: '8 par côté' }] });
    const seance = seanceDepuisTour(tour, '2026-12-17');
    expect(seance).toMatchObject({ date: '2026-12-17', origine: 'coach', statut: 'prevue', titre: 'Séance du Coach' });
    expect(seance?.blocs[0]?.items[0]).toEqual({ ficheId: DEAD_BUG.id, titre: 'Dead bug', dureeMin: 6, dosage: { series: 3, repetitions: '8 par côté' }, fait: false });
    expect(seanceDepuisTour({ ...tour, seance: undefined })).toBeNull();
  });

  it('sans IA, montre les fiches trouvées et dit pourquoi', () => {
    const tour = tourSansIA({ id: 's', at: 4, question: 'manchette', candidats: [MANCHETTE], raison: 'Tu es hors ligne.' });
    expect(tour.reponse).toBe('Tu es hors ligne. Voici les fiches qui parlent de ta question.');
    expect(tour.exercices).toHaveLength(1);
    expect(tour.sansIA).toBe('Tu es hors ligne.');
    expect(tourSansIA({ id: 's', at: 4, question: 'x', candidats: [], raison: 'Hors ligne.' }).reponse).toContain('pas trouvé');
  });

  it('propose 20 questions types', () => {
    expect(QUESTIONS_TYPES).toHaveLength(20);
    expect(new Set(QUESTIONS_TYPES).size).toBe(20);
  });
});

describe('conversation gardée sur l’appareil', () => {
  beforeEach(async () => {
    await db.kv.clear();
    await rechargerCoach();
  });

  it('ajoute, modifie et efface les échanges', async () => {
    await chargerCoach();
    const tour = tourSansIA({ id: 'x', at: 5, question: 'q', candidats: [], raison: 'r' });
    await ajouterTour(tour);
    await modifierTour('x', { seanceId: 'se_1' });
    expect(coachStore.get().tours[0]?.seanceId).toBe('se_1');
    await rechargerCoach();
    expect(coachStore.get().tours).toHaveLength(1);
    await effacerConversation();
    expect(coachStore.get().tours).toEqual([]);
  });

  it('ne garde que les 40 derniers échanges', async () => {
    for (let i = 0; i < 42; i += 1) await ajouterTour(tourSansIA({ id: `t${i}`, at: i, question: 'q', candidats: [], raison: 'r' }));
    expect(coachStore.get().tours).toHaveLength(40);
    expect(coachStore.get().tours[0]?.id).toBe('t2');
  });

  it('un historique abîmé repart de zéro sur l’appareil, mais bloque la restauration', () => {
    expect(coachHistoriqueSchema.parse({ tours: 'abîmé' })).toEqual({ tours: [] });
    expect(coachHistoriqueStrictSchema.safeParse({ tours: 'abîmé' }).success).toBe(false);
  });
});
