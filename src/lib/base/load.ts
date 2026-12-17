import { useEffect, useState } from 'react';
import { lirePack, type PackLu } from './pack';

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
