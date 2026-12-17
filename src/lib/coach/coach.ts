import { z } from 'zod';
import type { AIRequest, ChatMessage } from '../ai/types';
import { DOMAINE_COURT, LIEU_LABELS, MATERIEL_LABELS, NIVEAU_LABELS, TYPE_LABELS } from '../base/labels';
import { rechercherMots, rechercherSens } from '../base/recherche';
import { isoDay } from '../data/dates';
import type { Fiche, Profil, Seance } from '../data/schemas';
import { db } from '../store/db';
import { observable, useObservable } from '../store/observable';
import { profilEnClair } from '../store/profil';
import { COACH_KEY, coachHistoriqueSchema, type CoachHistorique, type CoachTour } from './schemas';

export * from './schemas';

/**
 * Le Coach : tu poses une question (à l'oral ou à l'écrit), il cherche d'abord dans les fiches de
 * la base (par les mots et par le sens), puis l'IA répond en s'appuyant seulement sur ces fiches.
 * Les exercices proposés sont des cartes cliquables ; une séance proposée s'enregistre en un geste.
 * Hors ligne ou sans IA, il montre les fiches qui correspondent à la question.
 */

export const COACH_PROMPT_VERSION = 1;
/** Fiches envoyées à l'IA avec la question : assez pour choisir, assez peu pour rester rapide. */
const MAX_CANDIDATS = 14;
/** Échanges précédents gardés comme contexte. */
const TOURS_DE_CONTEXTE = 3;
const MAX_TOURS = 40;

// --- Ce que l'IA renvoie ----------------------------------------------------------------------

export const coachIASchema = z.object({
  reponse: z.string().describe('La réponse au joueur : 3 à 8 phrases courtes, en paragraphes séparés par une ligne vide.'),
  exercices: z
    .array(z.object({ ficheId: z.string().describe('Identifiant exact d’une fiche de la liste.'), pourquoi: z.string().describe('Pourquoi cette fiche, en une phrase.') }))
    .describe('1 à 4 fiches de la liste, les plus utiles. Liste vide si aucune ne convient.'),
  seance: z.object({
    proposer: z.boolean().describe('Vrai si le joueur demande une séance, un entraînement ou un temps précis.'),
    titre: z.string(),
    items: z.array(
      z.object({
        ficheId: z.string(),
        dureeMin: z.number().describe('Durée de cet exercice en minutes.'),
        series: z.number().describe('Nombre de séries, 0 si sans objet.'),
        repetitions: z.string().describe('Répétitions, par exemple « 10 » ou « 8 par côté », vide si sans objet.'),
        duree: z.string().describe('Durée d’une série, par exemple « 30 s », vide si sans objet.'),
      }),
    ),
  }),
  relance: z.string().describe('Une question courte pour affiner la prochaine réponse, ou vide.'),
});
export type CoachIA = z.infer<typeof coachIASchema>;

export const COACH_SYSTEME = `Tu es le coach de volley-ball de l'app VolleyTracker. Tu parles à un joueur loisir, en français simple, en le tutoyant.

Règles
1. Réponds à sa question de façon concrète et courte : 3 à 8 phrases, une idée par phrase, des paragraphes séparés par une ligne vide. Pas de titres, pas de listes à puces.
2. Exercices : propose UNIQUEMENT des fiches de la liste « FICHES DISPONIBLES », par leur identifiant exact. Choisis les 1 à 4 plus adaptées à son niveau, à son matériel, au lieu et au temps dont il dispose. Dis en une phrase pourquoi chacune.
3. Si aucune fiche ne convient, dis-le franchement et donne un conseil général, présenté comme tel. N'invente jamais de fiche, de chiffre, d'étude ni de règle.
4. S'il demande une séance, un entraînement ou une durée (« 20 minutes »), propose une séance avec ces fiches (seance.proposer vrai) : un échauffement d'abord si la liste en contient un, des durées dont le total tient dans le temps demandé, un dosage simple.
5. Sécurité : douleur vive, gonflement, blessure qui ne passe pas : conseille d'arrêter et de voir un professionnel de santé. Pas de diagnostic.
6. Vocabulaire du volley en français : manchette, passe haute (touche), attaque, contre, défense, réception, service flottant, libéro, zones 1 à 6.
7. Relance : une question courte qui t'aiderait à mieux répondre la prochaine fois (matériel, temps, poste, douleur…), ou rien.`;

// --- Ce qui est gardé (schémas dans ./schemas, lus aussi par la sauvegarde) -------------------

export const coachStore = observable<CoachHistorique>({ tours: [] });
let charge: Promise<void> | undefined;

export function chargerCoach(): Promise<void> {
  charge ??= db.kv.get(COACH_KEY).then((rec) => coachStore.set(coachHistoriqueSchema.parse(rec?.value ?? {})));
  return charge;
}

export function rechargerCoach(): Promise<void> {
  charge = undefined;
  return chargerCoach();
}

async function enregistrer(h: CoachHistorique): Promise<void> {
  const garde = { tours: h.tours.slice(-MAX_TOURS) };
  await db.kv.put({ key: COACH_KEY, value: garde, updatedAt: Date.now() });
  coachStore.set(garde);
}

export async function ajouterTour(tour: CoachTour): Promise<void> {
  await chargerCoach();
  await enregistrer({ tours: [...coachStore.get().tours, tour] });
}

export async function modifierTour(id: string, patch: Partial<CoachTour>): Promise<void> {
  await chargerCoach();
  await enregistrer({ tours: coachStore.get().tours.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
}

export async function effacerConversation(): Promise<void> {
  await enregistrer({ tours: [] });
}

export function useCoach(): CoachHistorique {
  return useObservable(coachStore);
}

// --- Recherche des fiches et question à l'IA --------------------------------------------------

/** Les fiches à proposer à l'IA : par le sens (si possible) et par les mots, sans doublon. */
export async function candidatsPourQuestion(opts: {
  fiches: Fiche[];
  question: string;
  lotsVecteurs: string[];
  signal?: AbortSignal;
}): Promise<{ fiches: Fiche[]; parLeSens: boolean }> {
  const mots = rechercherMots(opts.fiches, opts.question).fiches.slice(0, MAX_CANDIDATS);
  const sens =
    opts.lotsVecteurs.length > 0
      ? await rechercherSens({ fiches: opts.fiches, lots: opts.lotsVecteurs, requete: opts.question, max: 10, ...(opts.signal ? { signal: opts.signal } : {}) })
      : { status: 'inactif' as const };
  const parSens = sens.status === 'pret' ? sens.resultats.map((r) => r.fiche) : [];
  const out: Fiche[] = [];
  // En alternance : le sens trouve ce que les mots ratent, les mots gardent les titres exacts.
  for (let i = 0; out.length < MAX_CANDIDATS && (i < parSens.length || i < mots.length); i += 1) {
    for (const f of [parSens[i], mots[i]]) if (f && !out.includes(f) && out.length < MAX_CANDIDATS) out.push(f);
  }
  return { fiches: out, parLeSens: parSens.length > 0 };
}

/** Une fiche en une ligne, pour l'IA. */
export function ficheEnLigne(f: Fiche): string {
  const infos = [
    DOMAINE_COURT[f.domaine],
    TYPE_LABELS[f.type],
    NIVEAU_LABELS[f.niveau],
    f.lieux.map((l) => LIEU_LABELS[l]).join('/'),
    f.materiel.map((m) => MATERIEL_LABELS[m]).join('/'),
    f.avecBallon ? 'avec ballon' : '',
    f.dureeMin ? `${f.dureeMin} min` : '',
    f.dosage ? [f.dosage.series ? `${f.dosage.series} séries` : '', f.dosage.repetitions ?? '', f.dosage.duree ?? ''].filter(Boolean).join(' × ') : '',
  ]
    .filter(Boolean)
    .join(', ');
  return `- [${f.id}] ${f.titre} (${infos}) : ${f.resume.slice(0, 220)}`;
}

export function construireRequeteCoach(opts: { question: string; candidats: Fiche[]; profil: Profil; historique: CoachTour[]; signal?: AbortSignal }): AIRequest {
  const messages: ChatMessage[] = [];
  for (const t of opts.historique.filter((x) => !x.sansIA).slice(-TOURS_DE_CONTEXTE)) {
    messages.push({ role: 'user', text: t.question }, { role: 'model', text: t.reponse });
  }
  messages.push({
    role: 'user',
    text: [
      `QUESTION : ${opts.question.trim()}`,
      '',
      'FICHES DISPONIBLES (choisis seulement parmi elles) :',
      opts.candidats.length ? opts.candidats.map(ficheEnLigne).join('\n') : '(aucune fiche ne correspond : réponds par un conseil général, présenté comme tel)',
    ].join('\n'),
  });
  return {
    task: 'coach',
    system: `${COACH_SYSTEME}\n\nLe joueur : ${profilEnClair(opts.profil)}`,
    messages,
    temperature: 0.5,
    json: { name: 'coach', schema: SCHEMA_COACH },
    timeoutMs: 60_000,
    ...(opts.signal ? { signal: opts.signal } : {}),
  };
}

const SCHEMA_COACH = (() => {
  const { $schema: _ignore, ...schema } = z.toJSONSchema(coachIASchema) as Record<string, unknown>;
  return schema;
})();

/** Garde seulement les fiches réellement proposées à l'IA : un identifiant inventé est écarté. */
export function tourDepuisIA(opts: { id: string; at: number; question: string; ia: CoachIA; candidats: Fiche[]; modele?: string }): CoachTour {
  const parId = new Map(opts.candidats.map((f) => [f.id, f]));
  const exercices = opts.ia.exercices
    .filter((e, i, all) => parId.has(e.ficheId) && all.findIndex((x) => x.ficheId === e.ficheId) === i)
    .slice(0, 4)
    .map((e) => ({ ficheId: e.ficheId, titre: parId.get(e.ficheId)!.titre, pourquoi: e.pourquoi.trim() }));
  const items = opts.ia.seance.items
    .filter((i) => parId.has(i.ficheId))
    .map((i) => ({
      ficheId: i.ficheId,
      titre: parId.get(i.ficheId)!.titre,
      ...(i.dureeMin > 0 ? { dureeMin: Math.round(i.dureeMin) } : {}),
      ...(i.series > 0 ? { series: Math.round(i.series) } : {}),
      ...(i.repetitions.trim() ? { repetitions: i.repetitions.trim() } : {}),
      ...(i.duree.trim() ? { duree: i.duree.trim() } : {}),
    }));
  return {
    id: opts.id,
    at: opts.at,
    question: opts.question.trim(),
    reponse: opts.ia.reponse.trim(),
    exercices,
    ...(opts.ia.seance.proposer && items.length ? { seance: { titre: opts.ia.seance.titre.trim() || 'Séance du Coach', items } } : {}),
    ...(opts.ia.relance.trim() ? { relance: opts.ia.relance.trim() } : {}),
    ...(opts.modele ? { modele: opts.modele } : {}),
  };
}

/** Sans IA : les fiches qui parlent de la question, avec la raison. */
export function tourSansIA(opts: { id: string; at: number; question: string; candidats: Fiche[]; raison: string }): CoachTour {
  return {
    id: opts.id,
    at: opts.at,
    question: opts.question.trim(),
    reponse: opts.candidats.length
      ? `${opts.raison} Voici les fiches qui parlent de ta question.`
      : `${opts.raison} Je n’ai pas trouvé de fiche qui parle de ta question.`,
    exercices: opts.candidats.slice(0, 5).map((f) => ({ ficheId: f.id, titre: f.titre, pourquoi: '' })),
    sansIA: opts.raison,
  };
}

/** La séance proposée, prête à enregistrer (Mode séance, Programme). */
export function seanceDepuisTour(tour: CoachTour, date = isoDay()): Omit<Seance, 'id' | 'createdAt' | 'updatedAt'> | null {
  if (!tour.seance) return null;
  return {
    date,
    titre: tour.seance.titre,
    origine: 'coach',
    blocs: [
      {
        titre: 'Proposé par le Coach',
        items: tour.seance.items.map((i) => ({
          ficheId: i.ficheId,
          titre: i.titre,
          ...(i.dureeMin ? { dureeMin: i.dureeMin } : {}),
          ...(i.series || i.repetitions || i.duree
            ? { dosage: { ...(i.series ? { series: i.series } : {}), ...(i.repetitions ? { repetitions: i.repetitions } : {}), ...(i.duree ? { duree: i.duree } : {}) } }
            : {}),
          fait: false,
        })),
      },
    ],
    statut: 'prevue',
  };
}

/** 20 questions types : les suggestions de l'écran vide, et la liste d'essai du Coach. */
export const QUESTIONS_TYPES = [
  'Je rate mes manchettes quand le service est flottant, qu’est-ce que je peux travailler seul ?',
  'Donne-moi 20 minutes de renfo pour sauter plus haut, j’ai juste un élastique.',
  'Explique-moi la rotation en 5-1 quand on est au service.',
  'Comment mieux placer mes mains en passe haute ?',
  'J’ai mal à l’épaule après les matchs, quels exercices de prévention ?',
  'Un échauffement de 10 minutes avant le match ?',
  'Comment ne pas paniquer quand je rate trois services de suite ?',
  'Quels exercices pour réussir mon service par le haut ?',
  'Je suis toujours en retard au contre, que faire ?',
  'Une séance de 30 minutes à la maison sans matériel.',
  'Comment me placer en défense quand l’adversaire attaque en 4 ?',
  'Exercices à deux avec un ballon pour la réception.',
  'Comment éviter les entorses de la cheville ?',
  'Je saute mal pour attaquer, comment travailler mon élan ?',
  'C’est quoi la faute de position ?',
  'Que fait le libéro, et qu’est-ce qu’il n’a pas le droit de faire ?',
  'Des exercices pour renforcer mes genoux ?',
  'Comment mieux communiquer avec mon équipe pendant le match ?',
  'Je débute au poste de passeur : par où commencer ?',
  'Récupération après un tournoi : qu’est-ce que je fais le lendemain ?',
] as const;
