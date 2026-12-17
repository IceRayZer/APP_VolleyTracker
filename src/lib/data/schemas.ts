import { z } from 'zod';
import {
  etiquetteSchema,
  LIEUX,
  LOCUTEURS,
  MATERIEL,
  NIVEAUX,
  POSTES,
  SEANCE_TYPES,
  sujetSchema,
} from './vocab';

/**
 * Contrat de données de VolleyTracker (étape 3).
 *
 * Toutes les données perso passent par ces schémas avant d'être écrites, et sont relues avec eux.
 * Règles :
 * - chaque élément perso a un identifiant, une date de création et une date de modification ;
 *   la plus récente gagne quand on fusionne deux appareils ;
 * - une suppression pose une date `deletedAt` au lieu d'effacer, pour que la fusion la voie passer ;
 * - on ajoute des champs facultatifs, on n'en retire jamais ; un changement de forme passe par une
 *   migration numérotée (src/lib/store/migrations.ts) ;
 * - la forme figée de chaque schéma est dans docs/contrat/ : un test échoue si elle change sans qu'on
 *   le décide.
 */

const timestamp = z.number().int().nonnegative();
const day = z.iso.date();

/** Champs communs à tout élément perso. */
const stamps = {
  id: z.string().min(3),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** Supprimé à cette date (gardé pour que la suppression se propage à la fusion). */
  deletedAt: timestamp.optional(),
};

// ---------------------------------------------------------------------------------------------
// Notes du journal

export const NOTE_KINDS = ['rapide', 'bilan', 'match'] as const;
export const PIPELINE_STEPS = ['sans-objet', 'en-attente', 'faite', 'echec'] as const;

export const segmentSchema = z.object({
  /** Positif, négatif, lacune, à travailler, reproche, conseil, question ou affirmation. */
  etiquette: etiquetteSchema,
  sujet: sujetSchema,
  /** Qui parle : toi, ton coach, un coéquipier… */
  locuteur: z.enum(LOCUTEURS).catch('moi'),
  /** La phrase d'origine, telle que dans la note. */
  citation: z.string(),
  /** Pour une question : date à laquelle tu l'as marquée résolue (elle quitte « Mes questions »). */
  resolueLe: timestamp.optional(),
});
export type Segment = z.infer<typeof segmentSchema>;

export const analysisSchema = z.object({
  at: timestamp,
  provider: z.string(),
  model: z.string(),
  /** Version des consignes d'analyse : permet de refaire les anciennes notes si elles changent. */
  promptVersion: z.number().int().min(1),
  resume: z.string().optional(),
  segments: z.array(segmentSchema),
  /** Date de ta dernière retouche des étiquettes : l'app ne les écrase plus sans te demander. */
  editedAt: timestamp.optional(),
});
export type Analysis = z.infer<typeof analysisSchema>;

export const transcriptSchema = z.object({
  /** Moteur : gemini-live, gemini-transcribe, groq-whisper, web-speech, parakeet… */
  engine: z.string(),
  model: z.string().optional(),
  mode: z.enum(['SMART', 'VERBATIM']).optional(),
  at: timestamp,
  /** Version mot à mot, consultable. */
  verbatim: z.string().optional(),
  /** Version propre rendue par le moteur, avant tes retouches. */
  clean: z.string().optional(),
});

export const audioRefSchema = z.object({
  mediaId: z.string(),
  /** Format exact (audio/webm sur Android et ordinateur, audio/mp4 sur iPhone…), pour la relecture après export. */
  mimeType: z.string(),
  durationMs: z.number().nonnegative(),
  bytes: z.number().int().nonnegative(),
});

const scale = z.number().int().min(1).max(5);

/** Contexte facultatif d'une note, posé en un geste. */
export const contexteSchema = z.object({
  seance: z.enum(SEANCE_TYPES).optional(),
  /** Énergie, fatigue, humeur et confiance de 1 (très bas) à 5 (très haut). */
  energie: scale.optional(),
  fatigue: scale.optional(),
  humeur: scale.optional(),
  confiance: scale.optional(),
  douleur: z
    .object({
      zone: z.string().trim().min(1),
      /** De 0 (rien) à 10 (insupportable). */
      intensite: z.number().int().min(0).max(10),
    })
    .optional(),
});
export type Contexte = z.infer<typeof contexteSchema>;

export const noteSchema = z.object({
  ...stamps,
  kind: z.enum(NOTE_KINDS).default('rapide').catch('rapide'),
  /** Jour de la séance ou du match dont parle la note. */
  day,
  /** Texte affiché, avec tes corrections. */
  text: z.string(),
  /** Vrai dès que tu as retouché le texte rendu par la dictée. */
  edited: z.boolean().default(false),
  transcript: transcriptSchema.optional(),
  audio: audioRefSchema.optional(),
  /** Où en est la note : transcription puis analyse (sans objet pour une note écrite). */
  pipeline: z
    .object({
      transcription: z.enum(PIPELINE_STEPS).catch('sans-objet'),
      analyse: z.enum(PIPELINE_STEPS).catch('en-attente'),
    })
    .default({ transcription: 'sans-objet', analyse: 'en-attente' }),
  analysis: analysisSchema.optional(),
  /** Sujets abordés (repris de l'analyse ou choisis à la main), pour filtrer et chercher. */
  sujets: z.array(sujetSchema).default([]),
  /** Étiquettes libres. */
  tags: z.array(z.string().trim().min(1)).default([]),
  match: z
    .object({
      adversaire: z.string().optional(),
      score: z.string().optional(),
      resultat: z.enum(['victoire', 'defaite', 'nul']).optional(),
      /** Poste joué pendant ce match. */
      poste: z.enum(POSTES).optional(),
    })
    .optional(),
  contexte: contexteSchema.optional(),
  links: z
    .object({
      fiches: z.array(z.string()).default([]),
      chantiers: z.array(z.string()).default([]),
      seanceId: z.string().optional(),
    })
    .default({ fiches: [], chantiers: [] }),
});
export type Note = z.infer<typeof noteSchema>;
export type NoteInput = z.input<typeof noteSchema>;

/** État affiché sur chaque note : enregistrée, en attente, transcrite, analysée. */
export function noteStatus(note: Note): 'enregistree' | 'en-attente' | 'transcrite' | 'analysee' | 'echec' {
  const { transcription, analyse } = note.pipeline;
  if (transcription === 'echec' || analyse === 'echec') return 'echec';
  if (analyse === 'faite') return 'analysee';
  if (transcription === 'en-attente') return 'en-attente';
  if (transcription === 'faite') return 'transcrite';
  return 'enregistree';
}

// ---------------------------------------------------------------------------------------------
// Médias (audio des notes, photos épinglées)

export const mediaSchema = z.object({
  ...stamps,
  kind: z.enum(['audio', 'photo']),
  /** Note ou fiche à laquelle le média appartient. */
  ownerId: z.string(),
  mimeType: z.string(),
  bytes: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative().optional(),
  data: z.instanceof(Blob),
});
export type Media = z.infer<typeof mediaSchema>;

// ---------------------------------------------------------------------------------------------
// Fiches (base de connaissances et fiches perso)

export const FICHE_TYPES = ['exercice', 'theorie', 'conseil', 'temoignage'] as const;
export const DOMAINES = ['technique', 'placement', 'renfo', 'detente', 'prevention', 'mental'] as const;
export const VERIFICATION = ['generee', 'verifiee', 'perso'] as const;

export const sourceSchema = z.object({
  /** Identifiant court de la source : free-exercise-db, fivb-manuel-1, perso… */
  id: z.string().min(1),
  /** Identifiant de l'élément dans sa source : sert à calculer l'identifiant permanent de la fiche. */
  originalId: z.string().min(1),
  titre: z.string().optional(),
  url: z.url().optional(),
  /** Unlicense, MIT, CC BY-SA 4.0, « synthèse originale »… */
  licence: z.string().min(1),
  /** Mention obligatoire à afficher, par exemple « © Gym visual ». */
  attribution: z.string().optional(),
});

export const dosageSchema = z.object({
  series: z.number().int().positive().optional(),
  repetitions: z.string().optional(),
  duree: z.string().optional(),
  repos: z.string().optional(),
});

export const mediaRefSchema = z.discriminatedUnion('kind', [
  /** Schéma SVG embarqué dans l'app, donc toujours là hors ligne. */
  z.object({ kind: z.literal('schema'), ref: z.string(), legende: z.string().optional() }),
  z.object({
    kind: z.literal('animation'),
    url: z.string(),
    attribution: z.string().optional(),
  }),
  z.object({ kind: z.literal('image'), url: z.string(), attribution: z.string().optional() }),
  z.object({
    kind: z.literal('video'),
    url: z.url(),
    titre: z.string(),
    /** Seconde exacte où le geste est montré. */
    debutSec: z.number().int().nonnegative().optional(),
    langue: z.string().optional(),
    enLigneSeulement: z.literal(true).default(true),
  }),
]);

const ficheShape = {
  /** « f_ » + 16 caractères calculés depuis la source (base), ou « fp_… » (fiche perso). */
  id: z.string().regex(/^fp?_[0-9a-z]+$/),
  /** Anciens identifiants de la même fiche (après un dédoublonnage), pour que les liens tiennent. */
  alias: z.array(z.string()).default([]),
  type: z.enum(FICHE_TYPES),
  domaine: z.enum(DOMAINES),
  titre: z.string().trim().min(3).max(120),
  resume: z.string().trim().min(10).max(500),
  objectif: z.string().optional(),
  gestes: z.array(sujetSchema).default([]),
  /** Vide : utile à tous les postes. */
  postes: z.array(z.enum(POSTES)).default([]),
  niveau: z.enum(NIVEAUX),
  lieux: z.array(z.enum(LIEUX)).min(1),
  materiel: z.array(z.enum(MATERIEL).catch('autre')).default(['aucun']),
  joueurs: z.object({ min: z.number().int().min(1), max: z.number().int().min(1).optional() }),
  avecBallon: z.boolean(),
  dureeMin: z.number().positive().optional(),
  dosage: dosageSchema.optional(),
  muscles: z.array(z.string()).default([]),
  etapes: z.array(z.string()).default([]),
  pointsCles: z.array(z.string()).default([]),
  /** Ce qu'il faut sentir ou voir en priorité. */
  repereVisuel: z.string().optional(),
  /** Le défaut classique du débutant, face à la bonne version. */
  aEviter: z.array(z.object({ faute: z.string(), correction: z.string() })).default([]),
  variantes: z
    .object({ plusFacile: z.array(z.string()).default([]), plusDur: z.array(z.string()).default([]) })
    .default({ plusFacile: [], plusDur: [] }),
  precautions: z.array(z.string()).default([]),
  medias: z.array(mediaRefSchema).default([]),
  sources: z.array(sourceSchema).default([]),
  verification: z.enum(VERIFICATION),
  /** Empreinte du contenu source : une fiche dont la source n'a pas changé n'est jamais refaite. */
  empreinte: z.string().optional(),
  /** Retirée de la base : reste lisible depuis ton historique. */
  retiree: z.boolean().default(false),
};

/** Fiche de la base de connaissances (fabriquée par GitHub Actions, livrée en packs). */
export const ficheSchema = z.object(ficheShape).superRefine((fiche, ctx) => {
  if (fiche.verification !== 'perso' && fiche.sources.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['sources'], message: 'Une fiche de la base cite au moins une source.' });
  }
});
export type Fiche = z.infer<typeof ficheSchema>;

/** Fiche perso : un exercice que ton coach t'a montré, dicté puis mis en fiche. */
export const fichePersoSchema = z.object({
  ...ficheShape,
  ...stamps,
  id: z.string().regex(/^fp_[0-9a-z]+$/),
  verification: z.literal('perso'),
});
export type FichePerso = z.infer<typeof fichePersoSchema>;

/** Ce que tu ajoutes à une fiche (de la base ou perso) : favori, photos, liens, remarque. */
export const ficheUserSchema = z.object({
  ficheId: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** Date d'ajout aux favoris (absente si ce n'est pas un favori). */
  favoriLe: timestamp.optional(),
  photos: z.array(z.string()).default([]),
  videos: z
    .array(z.object({ url: z.url(), titre: z.string().optional(), debutSec: z.number().int().nonnegative().optional() }))
    .default([]),
  remarque: z.string().optional(),
  /** « Pas pour moi » : le Programme ne la propose plus (absente si elle peut revenir). */
  ecarteeLe: timestamp.optional(),
  /** Copie de la fiche au moment où tu t'en es servi : une fiche retirée reste lisible. */
  copie: z.object(ficheShape).optional(),
});
export type FicheUser = z.infer<typeof ficheUserSchema>;

// ---------------------------------------------------------------------------------------------
// Chantiers, séances et programmes

export const chantierSchema = z.object({
  ...stamps,
  titre: z.string().trim().min(1),
  sujet: sujetSchema,
  description: z.string().optional(),
  statut: z.enum(['actif', 'en-pause', 'resolu']),
  /** 1 = priorité n°1. */
  priorite: z.number().int().min(1).max(9),
  /** Critère de réussite, concret et vérifiable. */
  critere: z.string().optional(),
  origine: z.enum(['synthese', 'coach', 'moi']),
  /** Les notes qui justifient ce chantier. */
  preuves: z
    .array(z.object({ noteId: z.string(), segment: z.number().int().nonnegative().optional() }))
    .default([]),
  fiches: z.array(z.string()).default([]),
  resoluLe: timestamp.optional(),
  /** Dernière fois que tu as répondu « oui, encore » à « Tu notes encore des soucis ? ». */
  verifieLe: timestamp.optional(),
});
export type Chantier = z.infer<typeof chantierSchema>;

export const seanceItemSchema = z.object({
  ficheId: z.string(),
  /** Copie du titre, lisible même si la fiche disparaît. */
  titre: z.string(),
  dosage: dosageSchema.optional(),
  dureeMin: z.number().positive().optional(),
  /** Pourquoi cet exercice est là (le chantier qu'il sert). */
  raison: z.string().optional(),
  chantierId: z.string().optional(),
  fait: z.boolean().default(false),
  /** Difficulté ressentie de 1 (très facile) à 5 (très dur) ; le Programme ajuste la suite. */
  ressenti: z.number().int().min(1).max(5).optional(),
});

export const seanceSchema = z.object({
  ...stamps,
  date: day,
  titre: z.string().trim().min(1),
  origine: z.enum(['programme', 'coach', 'moi']),
  programmeId: z.string().optional(),
  lieu: z.enum(LIEUX).optional(),
  blocs: z.array(z.object({ titre: z.string(), items: z.array(seanceItemSchema) })).default([]),
  statut: z.enum(['prevue', 'faite', 'sautee']),
  faiteLe: timestamp.optional(),
  /** Bilan de séance dans le journal. */
  noteId: z.string().optional(),
});
export type Seance = z.infer<typeof seanceSchema>;

export const programmeSchema = z.object({
  ...stamps,
  /** Lundi de la semaine concernée. */
  semaine: day,
  titre: z.string().trim().min(1),
  resume: z.string().optional(),
  chantiers: z.array(z.string()).default([]),
  seances: z.array(z.string()).default([]),
  statut: z.enum(['en-cours', 'termine']),
  /** Ce qui change par rapport à la semaine d'avant, et pourquoi. */
  ajustements: z.string().optional(),
});
export type Programme = z.infer<typeof programmeSchema>;

// ---------------------------------------------------------------------------------------------
// Profil et file d'attente

export const profilSchema = z.object({
  /** Ta présentation, dictée au premier lancement. */
  presentation: z.string().default(''),
  niveau: z.enum(NIVEAUX).catch('debutant'),
  /** Depuis quand tu joues, en clair (« 2025 », « l'an dernier »). */
  depuis: z.string().optional(),
  pratique: z.enum(['indoor', 'beach', 'les-deux']).catch('indoor'),
  /** Vide : pas de poste fixe. */
  postes: z.array(z.enum(POSTES)).catch([]).default([]),
  seancesParSemaine: z.number().int().min(0).max(14).optional().catch(undefined),
  /** Jours de volley (club, entraînement, match) : 0 = lundi … 6 = dimanche. */
  joursVolley: z.array(z.number().int().min(0).max(6)).catch([]).optional(),
  /** Séances perso voulues en plus du volley, par semaine. */
  seancesPerso: z.number().int().min(0).max(7).optional().catch(undefined),
  /** Matériel que tu as chez toi (en plus de ton poids du corps). */
  materiel: z.array(z.enum(MATERIEL)).catch([]).optional(),
});
export type Profil = z.infer<typeof profilSchema>;

export const JOB_KINDS = ['transcription', 'analyse', 'synthese', 'programme'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_STATUS = ['en-attente', 'en-cours', 'echec'] as const;

/** Tâche IA en file d'attente (hors ligne, quota atteint, panne) : traitée dès que possible. */
export const jobSchema = z.object({
  id: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
  kind: z.enum(JOB_KINDS),
  /** Élément concerné : une note, une semaine… */
  targetId: z.string(),
  status: z.enum(JOB_STATUS),
  /** Essais déjà comptés (les attentes de réseau, de clé ou de quota ne comptent pas). */
  attempts: z.number().int().nonnegative(),
  /** Pas avant cette heure. */
  notBefore: timestamp,
  /** Verrou avec expiration : un seul onglet traite la tâche, et un onglet fermé la libère. */
  lease: z.object({ owner: z.string(), until: timestamp }).optional(),
  lastError: z.object({ kind: z.string(), message: z.string(), at: timestamp }).optional(),
});
export type Job = z.infer<typeof jobSchema>;

/** Schéma de chaque table de données perso (hors réglages, clés et journal technique). */
export const TABLE_SCHEMAS = {
  notes: noteSchema,
  media: mediaSchema,
  fichesPerso: fichePersoSchema,
  ficheUser: ficheUserSchema,
  chantiers: chantierSchema,
  seances: seanceSchema,
  programmes: programmeSchema,
  jobs: jobSchema,
} as const;
export type DataTable = keyof typeof TABLE_SCHEMAS;
export const DATA_TABLES = Object.keys(TABLE_SCHEMAS) as DataTable[];
