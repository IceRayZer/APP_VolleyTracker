import { useEffect, useState } from 'react';
import type { Fiche } from '../data/schemas';
import { catalogueSchema, LOT_VALIDATION, type Catalogue } from './catalogue';
import { lirePack, type PackLu, type Revue } from './pack';

/**
 * Chargement des packs de fiches embarqués dans l'app (public/base/<lot>.json).
 * Le fichier est mis en cache à l'installation : il se relit hors ligne.
 */

export type EtatLot =
  | { status: 'chargement' }
  /** Le lot n'a pas encore été généré. */
  | { status: 'absent' }
  | { status: 'erreur'; message: string }
  | { status: 'pret'; pack: PackLu };

const cache = new Map<string, Promise<EtatLot>>();

export function urlDuLot(lot: string): string {
  return `${import.meta.env.BASE_URL}base/${encodeURIComponent(lot)}.json`;
}

/** Adresse d'un média de fiche : les chemins relatifs sont servis par l'app. */
export function urlMedia(url: string): string {
  return /^[a-z]+:/i.test(url) ? url : `${import.meta.env.BASE_URL}${url.replace(/^\//, '')}`;
}

export async function chargerLot(lot: string, fetchImpl: typeof fetch = fetch): Promise<EtatLot> {
  let res: Response;
  try {
    res = await fetchImpl(urlDuLot(lot), { cache: 'no-cache' });
  } catch {
    return { status: 'erreur', message: 'Impossible de lire les fiches pour le moment.' };
  }
  if (res.status === 404) return { status: 'absent' };
  if (!res.ok) return { status: 'erreur', message: `Fiches illisibles (erreur ${res.status}).` };
  // Sur certains serveurs, un fichier absent renvoie la page de l'app au lieu d'une erreur 404.
  if (!(res.headers.get('content-type') ?? '').includes('json')) return { status: 'absent' };
  try {
    return { status: 'pret', pack: lirePack(await res.json()) };
  } catch {
    return { status: 'erreur', message: 'Le fichier des fiches est abîmé.' };
  }
}

/** Le lot demandé, lu une seule fois par ouverture de l'app. */
export function useLot(lot: string): EtatLot {
  const [etat, setEtat] = useState<EtatLot>({ status: 'chargement' });
  useEffect(() => {
    let actif = true;
    let promesse = cache.get(lot);
    if (!promesse) {
      promesse = chargerLot(lot);
      cache.set(lot, promesse);
      // Une erreur passagère (réseau) ne reste pas en mémoire : on réessaiera à la prochaine visite.
      void promesse.then((e) => {
        if (e.status === 'erreur') cache.delete(lot);
      });
    }
    void promesse.then((e) => {
      if (actif) setEtat(e);
    });
    return () => {
      actif = false;
    };
  }, [lot]);
  return etat;
}

// --- Base complète (étape 6) : sommaire + un pack par domaine -----------------------------------

export interface BaseLue {
  /** Packs par domaine (technique, placement, renfo…), dans l'ordre du sommaire. */
  packs: PackLu[];
  /** Le jeu de validation, à relire à part. */
  validation?: PackLu;
  /** Toutes les fiches des packs par domaine, sans doublon ; le jeu de validation s'il n'y a qu'elle. */
  fiches: Fiche[];
  /** Ce que le contrôle automatique a relevé, toutes fiches confondues. */
  revue: Record<string, Revue>;
  /** Lots qui ont un fichier de vecteurs (recherche par le sens). */
  vecteurs: string[];
  ecartees: number;
}

export type EtatBase =
  | { status: 'chargement' }
  | { status: 'absent' }
  | { status: 'erreur'; message: string }
  | { status: 'pret'; base: BaseLue };

export function urlBase(fichier: string): string {
  return `${import.meta.env.BASE_URL}base/${fichier}`;
}

async function chargerCatalogue(fetchImpl: typeof fetch): Promise<Catalogue | null | 'erreur'> {
  let res: Response;
  try {
    res = await fetchImpl(urlBase('index.json'), { cache: 'no-cache' });
  } catch {
    return 'erreur';
  }
  if (res.status === 404 || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  if (!res.ok) return 'erreur';
  try {
    const parsed = catalogueSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Réunit les packs : une fiche présente dans deux packs n'apparaît qu'une fois. */
export function reunir(packs: PackLu[], validation: PackLu | undefined, vecteurs: string[] = []): BaseLue {
  const sources = packs.length > 0 ? packs : validation ? [validation] : [];
  const vues = new Set<string>();
  const fiches: Fiche[] = [];
  const revue: Record<string, Revue> = {};
  let ecartees = 0;
  for (const p of sources) {
    ecartees += p.ecartees;
    for (const f of p.fiches) {
      if (vues.has(f.id)) continue;
      vues.add(f.id);
      fiches.push(f);
      const r = p.revue[f.id];
      if (r) revue[f.id] = r;
    }
  }
  return { packs, ...(validation ? { validation } : {}), fiches, revue, vecteurs, ecartees };
}

export async function chargerBase(fetchImpl: typeof fetch = fetch): Promise<EtatBase> {
  const catalogue = await chargerCatalogue(fetchImpl);
  if (catalogue === 'erreur') {
    // Hors ligne sans sommaire en cache : on tente quand même le jeu de validation.
    const v = await chargerLot(LOT_VALIDATION, fetchImpl);
    return v.status === 'pret' ? { status: 'pret', base: reunir([], v.pack) } : v.status === 'absent' ? { status: 'absent' } : v;
  }
  const lots = catalogue ? catalogue.packs.map((p) => p.lot) : [LOT_VALIDATION];
  const etats = await Promise.all(lots.map(async (lot) => [lot, await chargerLot(lot, fetchImpl)] as const));
  const packs: PackLu[] = [];
  let validation: PackLu | undefined;
  for (const [lot, etat] of etats) {
    if (etat.status !== 'pret') continue;
    if (lot === LOT_VALIDATION) validation = etat.pack;
    else packs.push(etat.pack);
  }
  if (packs.length === 0 && !validation) {
    const erreur = etats.find(([, e]) => e.status === 'erreur')?.[1];
    return erreur && erreur.status === 'erreur' ? erreur : { status: 'absent' };
  }
  const vecteurs = catalogue ? catalogue.packs.filter((p) => p.vecteurs).map((p) => p.lot) : [];
  return { status: 'pret', base: reunir(packs, validation, vecteurs) };
}

let promesseBase: Promise<EtatBase> | undefined;

/** Toute la base, lue une seule fois par ouverture de l'app. */
export function useBase(): EtatBase {
  const [etat, setEtat] = useState<EtatBase>({ status: 'chargement' });
  useEffect(() => {
    let actif = true;
    if (!promesseBase) {
      promesseBase = chargerBase();
      void promesseBase.then((e) => {
        if (e.status === 'erreur') promesseBase = undefined;
      });
    }
    void promesseBase.then((e) => {
      if (actif) setEtat(e);
    });
    return () => {
      actif = false;
    };
  }, []);
  return etat;
}
