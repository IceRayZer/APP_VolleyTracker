import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Outils communs aux scripts de construction de la base de connaissances. */

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Cache local des téléchargements : jamais versionné (les documents protégés n'entrent pas dans le dépôt).
 * La variable VT_BASE_CACHE le déplace (les tests utilisent un dossier temporaire).
 */
export const CACHE_DIR = join(ROOT, '.cache', 'base');

/** Nom d'outil générique, sans donnée perso, comme le demandent Wikipédia et les autres sites. */
// En ASCII : un en-tête HTTP n'accepte pas les caractères accentués.
export const USER_AGENT = 'VolleyTracker-base/1.0 (open source volleyball exercise base builder)';

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class FetchError extends Error {
  readonly status: number | undefined;
  constructor(url: string, status: number | undefined, detail?: string) {
    super(`Téléchargement impossible (${status ?? 'réseau'}) : ${url}${detail ? ` (${detail})` : ''}`);
    this.name = 'FetchError';
    this.status = status;
  }
}

export interface FetchOptions {
  /** Durée de validité du cache, en millisecondes (30 jours par défaut). */
  ttlMs?: number;
  accept?: string;
  /** Nombre d'essais en cas d'erreur réseau ou serveur. */
  tries?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Télécharge une adresse en gardant une copie dans .cache/base/ : relancer le script ne
 * retélécharge rien, et un site momentanément en panne ne bloque pas une relance.
 */
export async function fetchCached(url: string, opts: FetchOptions = {}): Promise<Buffer> {
  const { ttlMs = 30 * 24 * 3600_000, accept = '*/*', tries = 3, fetchImpl = fetch } = opts;
  const dir = process.env.VT_BASE_CACHE || CACHE_DIR;
  const file = join(dir, sha256(url));
  try {
    const meta = JSON.parse(await readFile(`${file}.json`, 'utf8')) as { at: number };
    if (Date.now() - meta.at < ttlMs) return await readFile(file);
  } catch {
    // pas encore en cache
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const res = await fetchImpl(url, {
        headers: { 'user-agent': USER_AGENT, accept },
        redirect: 'follow',
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        const error = new FetchError(url, res.status);
        if (res.status < 500 && res.status !== 429) throw error;
        lastError = error;
      } else {
        const body = Buffer.from(await res.arrayBuffer());
        await mkdir(dir, { recursive: true });
        await writeFile(file, body);
        await writeFile(`${file}.json`, JSON.stringify({ url, at: Date.now(), bytes: body.length }));
        return body;
      }
    } catch (err) {
      if (err instanceof FetchError && err.status !== undefined && err.status < 500 && err.status !== 429) throw err;
      lastError = err;
    }
    if (attempt < tries) await sleep(1000 * 2 ** attempt);
  }
  if (lastError instanceof FetchError) throw lastError;
  throw new FetchError(url, undefined, lastError instanceof Error ? lastError.message : undefined);
}

export async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

export async function writeText(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}
