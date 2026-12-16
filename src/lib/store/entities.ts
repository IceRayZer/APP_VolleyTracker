import type { Table } from 'dexie';
import type { z } from 'zod';
import {
  chantierSchema,
  fichePersoSchema,
  noteSchema,
  programmeSchema,
  seanceSchema,
} from '../data/schemas';
import { newId, type IdKind } from '../data/ids';
import { log } from '../log/techlog';
import { db } from './db';

/**
 * Accès aux données perso : tout ce qui est écrit passe par le schéma du contrat de données,
 * et ce qui est relu aussi. Un élément abîmé n'est jamais effacé : il est signalé dans le journal
 * technique et laissé de côté à l'affichage.
 */

interface Stamped {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | undefined;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface EntityStore<T extends Stamped, I> {
  create(input: DistributiveOmit<I, 'id' | 'createdAt' | 'updatedAt'>): Promise<T>;
  get(id: string, opts?: { includeDeleted?: boolean }): Promise<T | undefined>;
  update(id: string, change: Partial<T> | ((current: T) => T)): Promise<T>;
  /** Suppression douce : la date de suppression se propage à la fusion entre appareils. */
  remove(id: string): Promise<void>;
  all(opts?: { includeDeleted?: boolean }): Promise<T[]>;
}

/** Date de modification toujours croissante, même pour deux écritures dans la même milliseconde. */
export function nextStamp(previous?: number): number {
  const now = Date.now();
  return previous === undefined ? now : Math.max(now, previous + 1);
}

export function createEntityStore<S extends z.ZodType<Stamped>>(
  name: string,
  // Le 3e paramètre (forme à l'insertion) varie selon la table ; on écrit toujours des éléments complets.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: () => Table<z.output<S>, string, any>,
  schema: S,
  kind: IdKind,
): EntityStore<z.output<S>, z.input<S>> {
  type T = z.output<S>;

  function read(raw: unknown): T | undefined {
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    const id = (raw as { id?: unknown } | null)?.id;
    void log('warn', 'donnees', `${name} ${String(id)} ne respecte pas le contrat, laissé de côté`, parsed.error.issues);
    return undefined;
  }

  async function write(value: unknown): Promise<T> {
    const parsed = schema.parse(value);
    await table().put(parsed);
    return parsed;
  }

  return {
    async create(input) {
      const now = Date.now();
      return write({ ...input, id: newId(kind, now), createdAt: now, updatedAt: now });
    },
    async get(id, opts) {
      const raw = await table().get(id);
      if (raw === undefined) return undefined;
      const value = read(raw);
      if (!value || (value.deletedAt !== undefined && !opts?.includeDeleted)) return undefined;
      return value;
    },
    async update(id, change) {
      return db.transaction('rw', table(), async () => {
        const raw = await table().get(id);
        const current = raw === undefined ? undefined : read(raw);
        if (!current) throw new Error(`${name} ${id} introuvable`);
        const next = typeof change === 'function' ? change(current) : { ...current, ...change };
        return write({ ...next, id, createdAt: current.createdAt, updatedAt: nextStamp(current.updatedAt) });
      });
    },
    async remove(id) {
      await db.transaction('rw', table(), async () => {
        const current = await table().get(id);
        if (!current || current.deletedAt !== undefined) return;
        const at = nextStamp(current.updatedAt);
        await table().put({ ...current, deletedAt: at, updatedAt: at });
      });
    },
    async all(opts) {
      const rows = await table().toArray();
      return rows
        .map(read)
        .filter((v): v is T => v !== undefined && (opts?.includeDeleted || v.deletedAt === undefined));
    },
  };
}

export const notes = createEntityStore('note', () => db.notes, noteSchema, 'note');
export const chantiers = createEntityStore('chantier', () => db.chantiers, chantierSchema, 'chantier');
export const seances = createEntityStore('séance', () => db.seances, seanceSchema, 'seance');
export const programmes = createEntityStore('programme', () => db.programmes, programmeSchema, 'programme');
export const fichesPerso = createEntityStore('fiche perso', () => db.fichesPerso, fichePersoSchema, 'fichePerso');
