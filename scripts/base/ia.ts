import { choisirModeleEmbedding, EMBED_DIMENSION, embedTextes, listEmbedModels } from '../../src/lib/ai/embeddings';
import { AIError } from '../../src/lib/ai/errors';
import { gemini } from '../../src/lib/ai/gemini';
import { MODEL_PREFERENCES } from '../../src/lib/ai/models';
import type { ChatMessage } from '../../src/lib/ai/types';
import { sleep } from './lib';

/**
 * L'IA gratuite (Gemini, avec la clé rangée dans les secrets du dépôt) vue par le script.
 * Respecte le quota par minute, réessaie les erreurs passagères et s'arrête proprement
 * quand le quota du jour est atteint : le lancement suivant reprend là où on s'est arrêté.
 */

export interface GenerateurIA {
  modele: string;
  generer(system: string, messages: ChatMessage[], schema: Record<string, unknown>): Promise<string>;
}

/** Quota du jour atteint (ou attente trop longue) : on arrête le lot sans rien perdre. */
export class QuotaEpuise extends Error {
  constructor(detail: string) {
    super(`Quota gratuit atteint : ${detail}`);
    this.name = 'QuotaEpuise';
  }
}

/** Erreur qui empêche tout le lot de tourner (clé refusée, modèle introuvable). */
export class ErreurBloquante extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErreurBloquante';
  }
}

export interface OptionsGemini {
  key: string;
  /** Modèle imposé (variable GEMINI_MODEL) ; sinon le premier modèle préféré disponible. */
  modele?: string;
  /** Écart minimal entre deux appels : 7 s, soit moins de 10 appels par minute. */
  intervalleMs?: number;
  /** Attente maximale acceptée quand le service demande de patienter. */
  attenteMaxMs?: number;
  provider?: typeof gemini;
  pause?: (ms: number) => Promise<void>;
  now?: () => number;
}

export async function choisirModele(key: string, impose: string | undefined, provider = gemini): Promise<string> {
  if (impose) return impose;
  const preferes = MODEL_PREFERENCES.gemini.synthese;
  try {
    const dispo = new Set(await provider.listModels({ key, signal: AbortSignal.timeout(30_000) }));
    const trouve = preferes.find((m) => dispo.has(m));
    if (trouve) return trouve;
  } catch (err) {
    if (err instanceof AIError && err.kind === 'auth') throw new ErreurBloquante('La clé GEMINI_API_KEY est refusée par Google.');
  }
  return preferes[0] ?? 'gemini-2.5-flash';
}

export async function creerGenerateurGemini(opts: OptionsGemini): Promise<GenerateurIA> {
  const provider = opts.provider ?? gemini;
  const pause = opts.pause ?? sleep;
  const now = opts.now ?? Date.now;
  const intervalle = opts.intervalleMs ?? 7000;
  const attenteMax = opts.attenteMaxMs ?? 90_000;
  const modele = await choisirModele(opts.key, opts.modele, provider);
  let dernierAppel = Number.NEGATIVE_INFINITY;

  async function appel(system: string, messages: ChatMessage[], schema: Record<string, unknown>): Promise<string> {
    const attente = dernierAppel + intervalle - now();
    if (attente > 0) await pause(attente);
    dernierAppel = now();
    return provider.generate({
      key: opts.key,
      model: modele,
      request: { task: 'synthese', system, messages, temperature: 0.4, json: { name: 'fiche', schema } },
      signal: AbortSignal.timeout(180_000),
    });
  }

  return {
    modele,
    generer: (system, messages, schema) => avecReprises(() => appel(system, messages, schema), modele, pause, attenteMax),
  };
}

/** Réessaie les erreurs passagères, attend un quota par minute, s'arrête proprement au quota du jour. */
async function avecReprises<T>(run: () => Promise<T>, modele: string, pause: (ms: number) => Promise<void>, attenteMax: number): Promise<T> {
  for (let essai = 1; ; essai += 1) {
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof AIError)) throw err;
      if (err.kind === 'auth') throw new ErreurBloquante('La clé GEMINI_API_KEY est refusée par Google.');
      if (err.kind === 'model-not-found') throw new ErreurBloquante(`Le modèle ${modele} n’est pas accessible avec cette clé.`);
      if (err.kind === 'quota') {
        const wait = err.retryAfterMs ?? 60_000;
        if (wait > attenteMax || essai >= 4) throw new QuotaEpuise(err.message);
        await pause(wait + 1000);
        continue;
      }
      if ((err.kind === 'server' || err.kind === 'timeout' || err.kind === 'network') && essai < 3) {
        await pause(5000 * essai);
        continue;
      }
      throw err;
    }
  }
}

/** Vecteurs de sens des fiches (recherche par le sens dans l'app). */
export interface Vectoriseur {
  modele: string;
  dimension: number;
  /** 100 textes au plus par appel. */
  vectoriser(textes: string[], titres: string[]): Promise<Float32Array[]>;
}

export async function creerVectoriseurGemini(opts: { key: string; modele?: string; intervalleMs?: number; pause?: (ms: number) => Promise<void> }): Promise<Vectoriseur | undefined> {
  const pause = opts.pause ?? sleep;
  let modele = opts.modele;
  if (!modele) {
    try {
      modele = choisirModeleEmbedding(await listEmbedModels(opts.key, AbortSignal.timeout(30_000)));
    } catch (err) {
      if (err instanceof AIError && err.kind === 'auth') throw new ErreurBloquante('La clé GEMINI_API_KEY est refusée par Google.');
      return undefined;
    }
  }
  if (!modele) return undefined;
  const choisi = modele;
  const intervalle = opts.intervalleMs ?? 2000;
  let dernier = Number.NEGATIVE_INFINITY;
  return {
    modele: choisi,
    dimension: EMBED_DIMENSION,
    vectoriser: (textes, titres) =>
      avecReprises(
        async () => {
          const attente = dernier + intervalle - Date.now();
          if (attente > 0) await pause(attente);
          dernier = Date.now();
          return embedTextes({ key: opts.key, model: choisi, textes, titres, task: 'RETRIEVAL_DOCUMENT', signal: AbortSignal.timeout(120_000) });
        },
        choisi,
        pause,
        90_000,
      ),
  };
}
