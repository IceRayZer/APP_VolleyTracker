import { fetchFailure } from './http';
import { GEMINI_BASE, geminiError } from './gemini';

/**
 * Vecteurs de sens (embeddings) de Gemini : la base de connaissances est « vectorisée » une fois
 * par GitHub Actions, et l'app ne calcule que le vecteur de ta question (avec ta clé gratuite).
 * Les deux côtés doivent utiliser le même modèle et la même dimension : le fichier des vecteurs
 * les indique.
 *
 * Les vecteurs sont rangés en entiers sur 8 bits (int8, en base64) : 4 fois plus légers que des
 * nombres à virgule, pour une précision de recherche quasi identique.
 */

/** Modèles d'embedding préférés, du plus récent au plus ancien (le premier disponible gagne). */
export const EMBED_PREFERENCES = ['gemini-embedding-2', 'gemini-embedding-001', 'text-embedding-004'];
/** Dimension gardée : assez pour bien chercher, assez petite pour un fichier léger. */
export const EMBED_DIMENSION = 256;

export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

/** Les modèles d'embedding accessibles avec cette clé. */
export async function listEmbedModels(key: string, signal: AbortSignal = AbortSignal.timeout(30_000)): Promise<string[]> {
  let res: Response;
  try {
    res = await fetch(`${GEMINI_BASE}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, signal });
  } catch (err) {
    throw fetchFailure(err, 'gemini', signal);
  }
  if (!res.ok) throw await geminiError(res);
  const data = (await res.json()) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.some((g) => g === 'embedContent' || g === 'batchEmbedContents'))
    .map((m) => (m.name ?? '').replace(/^models\//, ''))
    .filter(Boolean);
}

export function choisirModeleEmbedding(disponibles: string[]): string | undefined {
  for (const pref of EMBED_PREFERENCES) {
    const exact = disponibles.find((m) => m === pref);
    if (exact) return exact;
  }
  for (const pref of EMBED_PREFERENCES) {
    const proche = disponibles.find((m) => m.startsWith(pref));
    if (proche) return proche;
  }
  return disponibles.find((m) => /embedding/.test(m));
}

/**
 * Vecteurs de plusieurs textes en un appel (100 au plus). Renvoie des vecteurs normalisés.
 * `titres` sert seulement pour les documents (RETRIEVAL_DOCUMENT).
 */
export async function embedTextes(opts: {
  key: string;
  model: string;
  textes: string[];
  task: EmbedTask;
  dimension?: number;
  titres?: string[];
  signal?: AbortSignal;
}): Promise<Float32Array[]> {
  const dimension = opts.dimension ?? EMBED_DIMENSION;
  const signal = opts.signal ?? AbortSignal.timeout(60_000);
  const requests = opts.textes.map((text, i) => {
    const titre = opts.task === 'RETRIEVAL_DOCUMENT' ? opts.titres?.[i] : undefined;
    return {
      model: `models/${opts.model}`,
      content: { parts: [{ text }] },
      embedContentConfig: { taskType: opts.task, outputDimensionality: dimension, ...(titre ? { title: titre } : {}) },
    };
  });
  let res: Response;
  try {
    res = await fetch(`${GEMINI_BASE}/models/${opts.model}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.key },
      body: JSON.stringify({ requests }),
      signal,
    });
  } catch (err) {
    throw fetchFailure(err, 'gemini', signal);
  }
  if (!res.ok) throw await geminiError(res);
  const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
  const out = (data.embeddings ?? []).map((e) => normaliser(Float32Array.from(e.values ?? [])));
  if (out.length !== opts.textes.length || out.some((v) => v.length === 0)) {
    throw new Error('Réponse incomplète du service de vecteurs.');
  }
  // Certains modèles ignorent la dimension demandée : on tronque (les premières composantes portent l'essentiel).
  return out.map((v) => (v.length > dimension ? normaliser(v.slice(0, dimension)) : v));
}

export function normaliser(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

/** Vecteur normalisé → entiers de -127 à 127, en base64. */
export function encoderVecteur(v: Float32Array): string {
  let max = 0;
  for (const x of v) max = Math.max(max, Math.abs(x));
  const echelle = max > 0 ? 127 / max : 1;
  const bytes = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i += 1) bytes[i] = (Math.round((v[i] as number) * echelle) + 256) % 256;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decoderVecteur(b64: string): Int8Array {
  const bin = atob(b64);
  const out = new Int8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    const b = bin.charCodeAt(i);
    out[i] = b > 127 ? b - 256 : b;
  }
  return out;
}

/** Cosinus entre la question (nombres à virgule) et une fiche (entiers) : plus c'est proche de 1, plus le sens est proche. */
export function cosinus(q: Float32Array, v: Int8Array): number {
  let dot = 0;
  let nv = 0;
  const n = Math.min(q.length, v.length);
  for (let i = 0; i < n; i += 1) {
    const x = v[i] as number;
    dot += (q[i] as number) * x;
    nv += x * x;
  }
  return nv > 0 ? dot / Math.sqrt(nv) : 0;
}
