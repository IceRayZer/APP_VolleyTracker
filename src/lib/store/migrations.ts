import type { Transaction } from 'dexie';

/**
 * Évolutions numérotées de la base locale (IndexedDB).
 *
 * Règles, vérifiées par src/lib/store/migrations.test.ts :
 * - une version publiée ne se modifie plus : on en ajoute une nouvelle à la fin ;
 * - une migration ajoute ou transforme, elle n'efface jamais une donnée perso ;
 * - chaque nouvelle version arrive avec un test qui remplit la version d'avant et vérifie que tout
 *   est encore là après le passage.
 *
 * `stores` ne liste que les tables qui changent (syntaxe Dexie : clé primaire, puis index).
 */
export interface Migration {
  version: number;
  description: string;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => PromiseLike<unknown> | void;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'Socle : réglages, clés IA, journal technique.',
    stores: {
      kv: 'key',
      logs: '++id, at, level',
      secrets: 'id',
    },
  },
  {
    version: 2,
    description:
      'Contrat de données : notes, médias, fiches perso, favoris, chantiers, séances, programmes et file d’attente.',
    stores: {
      notes: 'id, day, updatedAt, *sujets, *tags',
      media: 'id, ownerId',
      fichesPerso: 'id, updatedAt',
      ficheUser: 'ficheId, updatedAt, favoriLe',
      chantiers: 'id, statut, updatedAt',
      seances: 'id, date, programmeId, updatedAt',
      programmes: 'id, semaine, updatedAt',
      jobs: 'id, [kind+targetId], [status+notBefore]',
    },
  },
];

export const DB_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;
