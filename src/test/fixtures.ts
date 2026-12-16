import type { KVRecord, LogEntry, SecretRecord } from '../lib/store/db';
import type { Migration } from '../lib/store/migrations';
import type {
  Chantier,
  FichePerso,
  FicheUser,
  Job,
  Media,
  Note,
  Programme,
  Seance,
} from '../lib/data/schemas';

/** Jeu de données complet, pour les tests de migrations et de sauvegarde. */

export const T0 = Date.UTC(2026, 11, 1, 18, 0, 0);

export const V1_KV: KVRecord[] = [
  {
    key: 'settings',
    value: {
      onboardingDone: true,
      theme: 'light',
      textSize: 'large',
      modelOverrides: { gemini: { coach: 'gemini-3.5-flash' }, groq: {} },
      resolvedModels: { gemini: { coach: 'gemini-3.5-flash', analyse: 'gemini-3.1-flash-lite' }, groq: {} },
      dictation: { engine: 'gemini-live', mode: 'SMART' },
    },
    updatedAt: T0,
  },
  {
    key: 'vault',
    value: {
      kdf: { alg: 'PBKDF2-SHA256', iterations: 600000, salt: 'c2VsLWRlLXRlc3Q=' },
      verifier: { v: 1, iv: 'aXYtdGVzdA==', ct: 'Y3QtdGVzdA==' },
    },
    updatedAt: T0,
  },
  {
    key: 'banc-dictee',
    value: [
      {
        id: 'essai-1',
        at: T0,
        engine: 'gemini-live',
        mode: 'SMART',
        model: 'gemini-3.5-transcribe-live',
        durationMs: 10_000,
        firstTextMs: 1726,
        finals: 1,
        words: 14,
        edits: 0,
        rating: 5,
        context: 'calme',
        text: 'J’aimerais faire un exercice sur les contres et surtout le plongeon.',
        debug: ['setupComplete', 'final: J’aimerais…'],
      },
    ],
    updatedAt: T0,
  },
];

export const V1_SECRETS: SecretRecord[] = [
  { id: 'gemini', mode: 'locked', box: { v: 1, iv: 'aXY=', ct: 'Y2xlLWNoaWZmcmVl' }, hint: 'WXYZ', updatedAt: T0 },
  { id: 'groq', mode: 'plain', value: 'gsk_cleDeTestQuiNeDoitJamaisSortir', hint: 'rtir', updatedAt: T0 },
];

export const V1_LOGS: LogEntry[] = [
  { at: T0, level: 'info', area: 'demarrage', message: 'Version 0.1.0' },
  { at: T0 + 1, level: 'warn', area: 'ia', message: 'Quota atteint' },
];

export const AUDIO_BYTES = new Uint8Array(Array.from({ length: 2048 }, (_, i) => (i * 37) % 256));

export function sampleData() {
  const note: Note = {
    id: 'n_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0 + 10,
    kind: 'bilan',
    day: '2026-12-01',
    text: 'Bonne séance. Ma réception est encore trop haute, le coach m’a dit de plier les jambes.',
    edited: true,
    transcript: {
      engine: 'gemini-live',
      model: 'gemini-3.5-transcribe-live',
      mode: 'SMART',
      at: T0 + 5,
      verbatim: 'euh bonne séance ma réception est encore trop haute',
      clean: 'Bonne séance. Ma réception est encore trop haute.',
    },
    audio: { mediaId: 'm_00000000aaaaaaaaaa', mimeType: 'audio/webm;codecs=opus', durationMs: 12_000, bytes: AUDIO_BYTES.byteLength },
    pipeline: { transcription: 'faite', analyse: 'faite' },
    analysis: {
      at: T0 + 20,
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      promptVersion: 1,
      resume: 'Réception trop haute, plier les jambes.',
      segments: [
        { etiquette: 'positif', sujet: 'autre', locuteur: 'moi', citation: 'Bonne séance.' },
        { etiquette: 'lacune', sujet: 'reception', locuteur: 'moi', citation: 'Ma réception est encore trop haute' },
        { etiquette: 'conseil', sujet: 'reception', locuteur: 'coach', citation: 'plier les jambes' },
      ],
    },
    sujets: ['reception'],
    tags: ['Entraînement'],
    links: { fiches: ['f_abcdefgh12345678'], chantiers: ['c_00000000aaaaaaaaaa'] },
  };
  const written: Note = {
    id: 'n_00000001bbbbbbbbbb',
    createdAt: T0 + 100,
    updatedAt: T0 + 100,
    deletedAt: T0 + 200,
    kind: 'rapide',
    day: '2026-12-02',
    text: 'Note supprimée, mais gardée pour la fusion.',
    edited: false,
    pipeline: { transcription: 'sans-objet', analyse: 'en-attente' },
    sujets: [],
    tags: [],
    links: { fiches: [], chantiers: [] },
  };
  const media: Media = {
    id: 'm_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0,
    kind: 'audio',
    ownerId: note.id,
    mimeType: 'audio/webm;codecs=opus',
    bytes: AUDIO_BYTES.byteLength,
    durationMs: 12_000,
    data: new Blob([AUDIO_BYTES], { type: 'audio/webm;codecs=opus' }),
  };
  const fichePerso: FichePerso = {
    id: 'fp_00000000cccccccccc',
    createdAt: T0,
    updatedAt: T0,
    alias: [],
    type: 'exercice',
    domaine: 'technique',
    titre: 'Manchette contre le mur',
    resume: 'Enchaîner des manchettes contre un mur en gardant les bras tendus.',
    gestes: ['reception'],
    postes: [],
    niveau: 'debutant',
    lieux: ['salle', 'exterieur'],
    materiel: ['ballon', 'mur'],
    joueurs: { min: 1 },
    avecBallon: true,
    dureeMin: 10,
    muscles: [],
    etapes: ['Se placer à 2 m du mur', 'Manchette, ballon au-dessus de la tête'],
    pointsCles: ['Bras tendus'],
    repereVisuel: 'Les coudes restent verrouillés.',
    aEviter: [{ faute: 'Plier les coudes', correction: 'Plier les jambes' }],
    variantes: { plusFacile: ['Lancer à la main'], plusDur: ['Alterner manchette et passe'] },
    precautions: [],
    medias: [{ kind: 'video', url: 'https://www.youtube.com/watch?v=exemple', titre: 'Démonstration', debutSec: 42, enLigneSeulement: true }],
    sources: [{ id: 'perso', originalId: 'coach-mardi', licence: 'perso' }],
    verification: 'perso',
    retiree: false,
  };
  const ficheUser: FicheUser = {
    ficheId: 'f_abcdefgh12345678',
    createdAt: T0,
    updatedAt: T0,
    favoriLe: T0,
    photos: [],
    videos: [{ url: 'https://www.youtube.com/watch?v=autre', titre: 'Mon lien' }],
    remarque: 'À refaire avant chaque match',
  };
  const chantier: Chantier = {
    id: 'c_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0,
    titre: 'Réception plus basse',
    sujet: 'reception',
    statut: 'actif',
    priorite: 1,
    critere: '8 réceptions sur 10 jouables',
    origine: 'synthese',
    preuves: [{ noteId: note.id, segment: 1 }],
    fiches: ['f_abcdefgh12345678'],
  };
  const seance: Seance = {
    id: 's_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0,
    date: '2026-12-03',
    titre: 'Séance réception',
    origine: 'programme',
    programmeId: 'p_00000000aaaaaaaaaa',
    blocs: [
      {
        titre: 'Échauffement',
        items: [{ ficheId: fichePerso.id, titre: fichePerso.titre, dureeMin: 10, raison: 'Chantier réception', chantierId: chantier.id, fait: true, ressenti: 4 }],
      },
    ],
    statut: 'faite',
    faiteLe: T0 + 3 * 86_400_000,
  };
  const programme: Programme = {
    id: 'p_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0,
    semaine: '2026-11-30',
    titre: 'Semaine réception',
    chantiers: [chantier.id],
    seances: [seance.id],
    statut: 'en-cours',
  };
  const job: Job = {
    id: 'j_00000000aaaaaaaaaa',
    createdAt: T0,
    updatedAt: T0,
    kind: 'analyse',
    targetId: written.id,
    status: 'en-cours',
    attempts: 1,
    notBefore: T0,
    lease: { owner: 'onglet-A', until: T0 + 60_000 },
    lastError: { kind: 'quota', message: 'Quota gratuit atteint', at: T0 },
  };
  return {
    notes: [note, written],
    media: [media],
    fichesPerso: [fichePerso],
    ficheUser: [ficheUser],
    chantiers: [chantier],
    seances: [seance],
    programmes: [programme],
    jobs: [job],
  };
}

/**
 * Fausse mise à jour (version 3), qui n'existe que dans les tests : un index en plus et une
 * transformation des notes et des chantiers, pour vérifier que rien ne se perd au passage.
 */
export const FAKE_V3: Migration = {
  version: 3,
  description: 'Fausse mise à jour de test.',
  stores: { notes: 'id, day, updatedAt, createdAt, *sujets, *tags' },
  upgrade: async (tx) => {
    await tx
      .table('notes')
      .toCollection()
      .modify((n: { tags?: string[] }) => {
        n.tags = [...new Set([...(n.tags ?? []).map((t) => t.toLowerCase()), 'v3'])];
      });
    await tx
      .table('chantiers')
      .toCollection()
      .modify((c: { description?: string }) => {
        c.description ??= 'Ajouté par la v3';
      });
  },
};

export async function blobBytes(blob: Blob): Promise<number[]> {
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}
