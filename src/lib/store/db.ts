import Dexie, { type EntityTable } from 'dexie';
import type { KdfParams, SealedBox } from '../crypto/vault';

/**
 * Base locale du navigateur (IndexedDB). Chaque évolution du schéma ajoute une version
 * numérotée : on n'écrit jamais une migration qui efface des données.
 *
 * Version 1 (socle) : réglages, clés IA, journal technique.
 * Les notes, fiches, chantiers et programmes arrivent avec le contrat de données (étape 3).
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

export interface SecretRecord {
  id: ProviderId;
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

export class VolleyDB extends Dexie {
  kv!: EntityTable<KVRecord, 'key'>;
  logs!: EntityTable<LogEntry, 'id'>;
  secrets!: EntityTable<SecretRecord, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      kv: 'key',
      logs: '++id, at, level',
      secrets: 'id',
    });
  }
}

export const db = new VolleyDB();
