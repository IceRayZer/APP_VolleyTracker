import { cosinus, decoderVecteur, embedTextes } from '../ai/embeddings';
import type { Fiche } from '../data/schemas';
import { SUJET_LABELS } from '../data/vocab';
import { STOP, sujetOfTerm } from '../journal/search';
import { words } from '../journal/text';
import { getKey } from '../store/secrets';
import { vecteursSchema } from './catalogue';
import { DOMAINE_COURT, LIEU_LABELS, MATERIEL_LABELS } from './labels';
import { urlBase } from './load';

/**
 * Recherche dans la Bibliothèque.
 * - Par les mots (toujours, hors ligne compris) : sans accents ni majuscules, avec les synonymes du
 *   volley (« bloc » trouve le contre) et du corps (« épaule » trouve deltoïdes et coiffe des rotateurs).
 * - Par le sens (en ligne, avec ta clé Gemini) : ta question est changée en vecteur et comparée aux
 *   vecteurs des fiches, calculés à l'avance. « J'ai mal aux genoux après les sauts » trouve des
 *   fiches qui ne contiennent aucun de ces mots.
 */

/** Synonymes propres à la Bibliothèque (corps, matériel, lieux), sans accents. Le début du mot suffit. */
export const SYNONYMES_BIBLIOTHEQUE: Array<[RegExp, string[]]> = [
  [/^epaule/, ['epaule', 'deltoide', 'coiffe des rotateurs', 'rotateur']],
  [/^jambe/, ['jambe', 'quadriceps', 'ischio', 'mollet', 'fessier', 'squat', 'fente']],
  [/^cuisse/, ['cuisse', 'quadriceps', 'ischio', 'adducteur']],
  [/^(abdo|ventre|sangle)/, ['abdo', 'abdominaux', 'gainage', 'oblique', 'tronc']],
  [/^(tronc|core|gainage)/, ['gainage', 'abdominaux', 'oblique', 'lombaire', 'tronc']],
  [/^dos$/, ['dos', 'lombaire', 'dorsaux', 'trapeze']],
  [/^bras$/, ['bras', 'biceps', 'triceps', 'avant bras']],
  [/^(fesse|fessier)/, ['fessier', 'fesse', 'hanche']],
  [/^genou/, ['genou', 'rotule', 'tendon rotulien', 'quadriceps']],
  [/^cheville/, ['cheville', 'entorse', 'mollet', 'equilibre', 'proprioception']],
  [/^(saut|sauter|detente|plio)/, ['saut', 'detente', 'pliometri', 'bondir', 'sauter']],
  [/^(elastique|bande)/, ['elastique', 'bande']],
  [/^(maison|chez)/, ['maison']],
  [/^(etire|souple|mobilit)/, ['etirement', 'mobilite', 'souplesse']],
  [/^echauff/, ['echauffement', 'activation']],
  [/^(cardio|endurance|souffle)/, ['cardio', 'endurance', 'souffle']],
];

interface Indexee {
  titre: string;
  texte: string;
}

const index = new WeakMap<Fiche, Indexee>();

function indexer(f: Fiche): Indexee {
  let i = index.get(f);
  if (!i) {
    i = {
      titre: words(f.titre),
      texte: words(
        [
          f.titre,
          f.resume,
          f.objectif ?? '',
          DOMAINE_COURT[f.domaine],
          ...f.gestes.map((g) => SUJET_LABELS[g]),
          ...f.muscles,
          ...f.materiel.map((m) => MATERIEL_LABELS[m]),
          ...f.lieux.map((l) => LIEU_LABELS[l]),
          ...f.etapes,
          ...f.pointsCles,
          ...f.alias,
        ].join(' '),
      ),
    };
    index.set(f, i);
  }
  return i;
}

export interface Terme {
  mot: string;
  /** Le mot et ses synonymes, sans accents. */
  variantes: string[];
  /** Sujet du volley désigné par le mot (« bloc » → contre). */
  sujet: Fiche['gestes'][number] | null;
}

export function analyser(requete: string): Terme[] {
  const mots = words(requete)
    .split(' ')
    .filter((m) => m.length > 1 && !STOP.has(m));
  return [...new Set(mots)].map((mot) => {
    const variantes = new Set([mot]);
    // Pluriel simple : « genoux », « épaules ».
    if (mot.length > 4 && /[sx]$/.test(mot)) variantes.add(mot.slice(0, -1));
    for (const [motif, syn] of SYNONYMES_BIBLIOTHEQUE) if (motif.test(mot)) for (const s of syn) variantes.add(s);
    const sujet = sujetOfTerm(mot);
    return { mot, variantes: [...variantes], sujet: sujet === 'autre' ? null : sujet };
  });
}

function noteTerme(f: Fiche, i: Indexee, t: Terme): number {
  let note = 0;
  for (const v of t.variantes) {
    if (i.titre.includes(v)) note = Math.max(note, v === t.mot ? 6 : 4);
    else if (i.texte.includes(v)) note = Math.max(note, v === t.mot ? 3 : 2);
  }
  if (t.sujet && f.gestes.includes(t.sujet)) note = Math.max(note, 1.5);
  return note;
}

export interface ResultatMots {
  fiches: Fiche[];
  /** Vrai si aucune fiche ne contient tous les mots : on montre celles qui en contiennent le plus. */
  partiel: boolean;
}

/** Recherche par les mots : toutes les fiches qui contiennent chaque mot (ou un synonyme), les plus pertinentes d'abord. */
export function rechercherMots(fiches: Fiche[], requete: string): ResultatMots {
  const termes = analyser(requete);
  if (termes.length === 0) return { fiches, partiel: false };
  const notes = fiches.map((f) => {
    const i = indexer(f);
    const parTerme = termes.map((t) => noteTerme(f, i, t));
    return { f, trouves: parTerme.filter((n) => n > 0).length, total: parTerme.reduce((a, b) => a + b, 0) };
  });
  const tous = notes.filter((n) => n.trouves === termes.length);
  if (tous.length > 0 || termes.length === 1) {
    return { fiches: tous.sort((a, b) => b.total - a.total).map((n) => n.f), partiel: false };
  }
  const partiels = notes.filter((n) => n.trouves > 0).sort((a, b) => b.trouves - a.trouves || b.total - a.total);
  return { fiches: partiels.slice(0, 50).map((n) => n.f), partiel: partiels.length > 0 };
}

// --- Par le sens -----------------------------------------------------------------------------

export interface VecteursLus {
  modele: string;
  dimension: number;
  vecteurs: Map<string, Int8Array>;
}

const vecteursCache = new Map<string, Promise<VecteursLus | null>>();

/** Les vecteurs des fiches d'un lot (téléchargés une fois, en ligne seulement). */
export function chargerVecteurs(lot: string, fetchImpl: typeof fetch = fetch): Promise<VecteursLus | null> {
  let p = vecteursCache.get(lot);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetchImpl(urlBase(`${encodeURIComponent(lot)}.vec.json`));
        if (!res.ok) return null;
        const parsed = vecteursSchema.safeParse(await res.json());
        if (!parsed.success) return null;
        const vecteurs = new Map<string, Int8Array>();
        for (const [id, { v }] of Object.entries(parsed.data.vecteurs)) vecteurs.set(id, decoderVecteur(v));
        return { modele: parsed.data.modele, dimension: parsed.data.dimension, vecteurs };
      } catch {
        return null;
      }
    })();
    vecteursCache.set(lot, p);
    void p.then((v) => {
      if (!v) vecteursCache.delete(lot);
    });
  }
  return p;
}

const questions = new Map<string, Float32Array>();

export type EtatSens =
  | { status: 'inactif' }
  | { status: 'sans-cle' }
  | { status: 'hors-ligne' }
  | { status: 'indisponible' }
  | { status: 'erreur'; message: string }
  | { status: 'pret'; resultats: Array<{ fiche: Fiche; score: number }> };

/** Les fiches les plus proches du sens de la question (score de 0 à 1). */
export async function rechercherSens(opts: {
  fiches: Fiche[];
  lots: string[];
  requete: string;
  max?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<EtatSens> {
  const requete = opts.requete.trim();
  if (requete.length < 3 || opts.lots.length === 0) return { status: 'inactif' };
  const key = getKey('gemini');
  if (!key) return { status: 'sans-cle' };
  const tous = (await Promise.all(opts.lots.map((l) => chargerVecteurs(l, opts.fetchImpl)))).filter((v): v is VecteursLus => v !== null);
  const premier = tous[0];
  if (!premier) return { status: 'indisponible' };
  // Tous les lots sont vectorisés par le même modèle ; un lot d'un autre modèle est ignoré.
  const lus = tous.filter((v) => v.modele === premier.modele && v.dimension === premier.dimension);
  const cle = `${premier.modele}:${premier.dimension}:${requete.toLowerCase()}`;
  let q = questions.get(cle);
  if (!q) {
    try {
      const [v] = await embedTextes({
        key,
        model: premier.modele,
        textes: [requete],
        task: 'RETRIEVAL_QUERY',
        dimension: premier.dimension,
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      if (!v) return { status: 'indisponible' };
      q = v;
      questions.set(cle, q);
    } catch (err) {
      if (opts.signal?.aborted) return { status: 'inactif' };
      return { status: 'erreur', message: err instanceof Error ? err.message : 'Recherche par le sens impossible.' };
    }
  }
  const resultats: Array<{ fiche: Fiche; score: number }> = [];
  for (const fiche of opts.fiches) {
    const v = lus.map((l) => l.vecteurs.get(fiche.id)).find(Boolean);
    if (v) resultats.push({ fiche, score: cosinus(q, v) });
  }
  resultats.sort((a, b) => b.score - a.score);
  return { status: 'pret', resultats: resultats.slice(0, opts.max ?? 12) };
}
