import { ficheUserSchema, type Fiche, type FicheUser } from '../data/schemas';
import { log } from '../log/techlog';
import { db } from './db';
import { nextStamp } from './entities';
import { useLiveQuery } from './live';

/**
 * Ce que tu ajoutes à une fiche : favori (« Ajouter à mon programme »), « Pas pour moi », remarque.
 * Une ligne par fiche, rangée sous l'identifiant de la fiche ; validée par le contrat de données
 * à l'écriture comme à la lecture. Une copie de la fiche est gardée : si elle sort un jour de la
 * base, ton programme la relit quand même.
 */

function lire(raw: unknown): FicheUser | undefined {
  const parsed = ficheUserSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  void log('warn', 'donnees', 'Ajout sur une fiche illisible, laissé de côté', parsed.error.issues);
  return undefined;
}

export async function lireFicheUser(ficheId: string): Promise<FicheUser | undefined> {
  const raw = await db.ficheUser.get(ficheId);
  return raw === undefined ? undefined : lire(raw);
}

export async function toutesFichesUser(): Promise<FicheUser[]> {
  const rows = await db.ficheUser.toArray();
  return rows.map(lire).filter((x): x is FicheUser => x !== undefined);
}

/** Modifie (ou crée) la ligne d'une fiche, dans une transaction. */
export async function modifierFicheUser(fiche: Fiche, change: (current: FicheUser) => FicheUser): Promise<FicheUser> {
  return db.transaction('rw', db.ficheUser, async () => {
    const raw = await db.ficheUser.get(fiche.id);
    const now = Date.now();
    const current = (raw === undefined ? undefined : lire(raw)) ?? ficheUserSchema.parse({ ficheId: fiche.id, createdAt: now, updatedAt: now });
    const next = ficheUserSchema.parse({
      ...change(current),
      ficheId: fiche.id,
      createdAt: current.createdAt,
      updatedAt: nextStamp(current.updatedAt),
      copie: fiche,
    });
    await db.ficheUser.put(next);
    return next;
  });
}

function sans<K extends keyof FicheUser>(u: FicheUser, k: K): FicheUser {
  const { [k]: _retire, ...reste } = u;
  return reste as FicheUser;
}

/** « Ajouter à mon programme » / « Retirer de mon programme ». Ajouter efface un « Pas pour moi ». */
export function basculerFavori(fiche: Fiche, oui: boolean): Promise<FicheUser> {
  return modifierFicheUser(fiche, (u) => (oui ? { ...sans(u, 'ecarteeLe'), favoriLe: Date.now() } : sans(u, 'favoriLe')));
}

/** « Pas pour moi » : le Programme ne la propose plus. Écarter retire aussi des favoris. */
export function basculerEcartee(fiche: Fiche, oui: boolean): Promise<FicheUser> {
  return modifierFicheUser(fiche, (u) => (oui ? { ...sans(u, 'favoriLe'), ecarteeLe: Date.now() } : sans(u, 'ecarteeLe')));
}

export interface Preferences {
  favoris: Set<string>;
  ecartees: Set<string>;
  /** Fiches favorites dans l'ordre d'ajout, le plus récent d'abord, avec leur copie. */
  listeFavoris: FicheUser[];
}

export function preferencesDe(lignes: readonly FicheUser[]): Preferences {
  const listeFavoris = lignes.filter((u) => u.favoriLe !== undefined).sort((a, b) => (b.favoriLe ?? 0) - (a.favoriLe ?? 0));
  return {
    favoris: new Set(listeFavoris.map((u) => u.ficheId)),
    ecartees: new Set(lignes.filter((u) => u.ecarteeLe !== undefined).map((u) => u.ficheId)),
    listeFavoris,
  };
}

/** Favoris et fiches écartées, à jour en direct. */
export function usePreferences(): Preferences | undefined {
  const lignes = useLiveQuery(() => toutesFichesUser(), []);
  return lignes ? preferencesDe(lignes) : undefined;
}

export function useFicheUser(ficheId: string): FicheUser | undefined | null {
  const u = useLiveQuery(async () => (await lireFicheUser(ficheId)) ?? null, [ficheId]);
  return u;
}
