import Dexie, { type EntityTable } from 'dexie';
import type { KdfParams, SealedBox } from '../crypto/vault';
import type {
  Chantier,
  FichePerso,
  FicheUser,
  Job,
  Media,
  Note,
  Programme,
  Seance,
} from '../data/schemas';
import { MIGRATIONS, type Migration } from './migrations';
import { observable } from './observable';

/**
 * Base locale du navigateur (IndexedDB). Ses versions successives sont dans migrations.ts ;
 * la forme de chaque donnée est dans src/lib/data/schemas.ts.
 */

export interface KVRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  id?: number;
  at: number;
  level: LogLevel;
  area: string;
  message: string;
  detail?: string;
}

export type ProviderId = 'gemini' | 'groq';
/** Secrets gardés sur l'appareil : clés IA, jeton GitHub et phrase de la synchronisation. */
export type SecretId = ProviderId | 'github' | 'sync';

export interface SecretRecord {
  id: SecretId;
  mode: 'plain' | 'locked';
  /** Présent seulement en mode « plain ». */
  value?: string;
  /** Présent seulement en mode « locked ». */
  box?: SealedBox;
  /** Les 4 derniers caractères, pour reconnaître la clé sans l'afficher. */
  hint: string;
  updatedAt: number;
}

export interface VaultRecord {
  key: 'vault';
  value: { kdf: KdfParams; verifier: SealedBox };
  updatedAt: number;
}

export const DB_NAME = 'volleytracker';

/**
 * Passe à vrai quand une version plus récente de l'app ouvre la base dans un autre onglet :
 * cet onglet-ci ferme sa connexion et propose de recharger.
 */
export const dbOutdated = observable(false);

export class VolleyDB extends Dexie {
  kv!: EntityTable<KVRecord, 'key'>;
  logs!: EntityTable<LogEntry, 'id'>;
  secrets!: EntityTable<SecretRecord, 'id'>;
  notes!: EntityTable<Note, 'id'>;
  media!: EntityTable<Media, 'id'>;
  fichesPerso!: EntityTable<FichePerso, 'id'>;
  ficheUser!: EntityTable<FicheUser, 'ficheId'>;
  chantiers!: EntityTable<Chantier, 'id'>;
  seances!: EntityTable<Seance, 'id'>;
  programmes!: EntityTable<Programme, 'id'>;
  jobs!: EntityTable<Job, 'id'>;

  constructor(name = DB_NAME, migrations: readonly Migration[] = MIGRATIONS) {
    super(name);
    for (const m of migrations) {
      const version = this.version(m.version).stores(m.stores);
      if (m.upgrade) version.upgrade(m.upgrade);
    }
    this.on('versionchange', () => {
      this.close();
      if (name === DB_NAME) dbOutdated.set(true);
      return false;
    });
  }
}

export const db = new VolleyDB();
