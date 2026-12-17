import Dexie from 'dexie';
import { z } from 'zod';
import {
  decryptBytes,
  DEFAULT_ITERATIONS,
  deriveKey,
  encryptBytes,
  fromBase64,
  newIv,
  newKdfParams,
  toBase64,
  WrongSecretError,
} from '../crypto/vault';
import { isoDay } from '../data/dates';
import { profilSchema, TABLE_SCHEMAS, type DataTable, type Job } from '../data/schemas';
import { relectureSchema } from '../base/relecture';
import { coachHistoriqueStrictSchema } from '../coach/schemas';
import { trialSchema } from '../dictation/bench';
import { log } from '../log/techlog';
import { db as defaultDb, VolleyDB, type KVRecord } from '../store/db';
import { MIGRATIONS, type Migration } from '../store/migrations';
import { settingsSchema } from '../store/settings';
import {
  BackupError,
  encodeHeader,
  FILE_EXTENSION,
  FILE_FORMAT,
  HEADER_PEEK_BYTES,
  packFile,
  packPayload,
  parseHeader,
  unpackFile,
  unpackPayload,
  type BackupHeader,
} from './format';

/**
 * Sauvegarde chiffrée de toutes tes données perso dans un fichier, et restauration.
 *
 * - Contenu : notes, audios, photos, fiches perso, favoris, chantiers, séances, programmes, tâches en
 *   attente, réglages, profil et essais de dictée.
 * - Jamais dedans : tes clés IA, le verrou, le journal technique.
 * - Chiffrement : PBKDF2-SHA256 (600 000 itérations, sel neuf) puis AES-GCM, vecteur neuf à chaque fois.
 * - Restauration par fusion : pour chaque élément, la version la plus récente gagne ; rien de ce qui
 *   est sur l'appareil n'est effacé. Une sauvegarde d'une version plus ancienne passe d'abord par les
 *   mêmes migrations que la base.
 */

export const MIN_PASSPHRASE_LENGTH = 8;
export const LAST_BACKUP_KEY = 'derniere-sauvegarde';

/** Réglages qui voyagent dans la sauvegarde (jamais le verrou ni les clés). */
const KV_VALIDATORS: Record<string, z.ZodType> = {
  settings: settingsSchema,
  profil: profilSchema,
  'banc-dictee': z.array(trialSchema),
  'relecture-base': relectureSchema,
  coach: coachHistoriqueStrictSchema,
};
export const BACKUP_KV_KEYS = Object.keys(KV_VALIDATORS);

/** Tables recopiées telles quelles (les médias sont à part : leurs octets vont après le sommaire). */
const RECORD_TABLES = [
  'notes',
  'fichesPerso',
  'ficheUser',
  'chantiers',
  'seances',
  'programmes',
  'jobs',
] as const satisfies readonly DataTable[];

const manifestSchema = z.object({
  dbVersion: z.number().int().min(1),
  createdAt: z.number(),
  appVersion: z.string(),
  tables: z.record(z.string(), z.array(z.unknown())),
  kv: z.array(z.object({ key: z.string(), value: z.unknown(), updatedAt: z.number() })),
  media: z.array(
    z.object({
      record: z.record(z.string(), z.unknown()),
      offset: z.number().int().nonnegative(),
      length: z.number().int().nonnegative(),
    }),
  ),
});

export interface DataCounts {
  notes: number;
  audios: number;
  photos: number;
  fichesPerso: number;
  favoris: number;
  chantiers: number;
  seances: number;
  programmes: number;
}

export interface ExportResult {
  blob: Blob;
  fileName: string;
  bytes: number;
  counts: DataCounts;
  /** Empreinte du contenu (sans dates d'export) : deux appareils à jour ont la même. */
  empreinte: string;
}

/** Réglages propres à un appareil, qui ne voyagent pas avec la synchronisation. */
export const KV_PROPRES_A_L_APPAREIL = ['settings', 'banc-dictee'];

/** JSON aux clés triées : le même contenu donne toujours le même texte. */
export function jsonStable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonStable).join(',')}]`;
  if (v && typeof v === 'object' && !(v instanceof Blob)) {
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${jsonStable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

async function sha256(texte: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface OptionsExport {
  iterations?: number;
  now?: number;
  target?: VolleyDB;
  /**
   * Pour la synchronisation : sans audios ni photos (trop lourds), sans tâches en attente (propres à
   * l'appareil) ni réglages de l'appareil, et sans compter comme une sauvegarde.
   */
  pourSynchro?: boolean;
}

export interface TableSummary {
  added: number;
  updated: number;
  kept: number;
  invalid: number;
}

export interface ImportSummary {
  header: BackupHeader;
  tables: Record<DataTable, TableSummary>;
  /** Réglages remplacés par ceux de la sauvegarde (plus récents). */
  kvUpdated: string[];
  /** Total des éléments ajoutés ou mis à jour. */
  changed: number;
  invalid: number;
}

const alive = (r: { deletedAt?: number }) => r.deletedAt === undefined;

export async function countData(target: VolleyDB = defaultDb): Promise<DataCounts> {
  const [notes, media, fichesPerso, ficheUser, chantiers, seances, programmes] = await Promise.all([
    target.notes.toArray(),
    target.media.toArray(),
    target.fichesPerso.toArray(),
    target.ficheUser.toArray(),
    target.chantiers.toArray(),
    target.seances.toArray(),
    target.programmes.toArray(),
  ]);
  return {
    notes: notes.filter(alive).length,
    audios: media.filter((m) => alive(m) && m.kind === 'audio').length,
    photos: media.filter((m) => alive(m) && m.kind === 'photo').length,
    fichesPerso: fichesPerso.filter(alive).length,
    favoris: ficheUser.filter((f) => f.favoriLe !== undefined).length,
    chantiers: chantiers.filter(alive).length,
    seances: seances.filter(alive).length,
    programmes: programmes.filter(alive).length,
  };
}

function checkPassphrase(passphrase: string) {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new BackupError('passphrase-too-short');
}

export function backupFileName(now = Date.now()): string {
  return `volleytracker-sauvegarde-${isoDay(now)}${FILE_EXTENSION}`;
}

export async function exportBackup(passphrase: string, opts: OptionsExport = {}): Promise<ExportResult> {
  checkPassphrase(passphrase);
  const target = opts.target ?? defaultDb;
  const now = opts.now ?? Date.now();
  const dbVersion = target.verno;
  const synchro = opts.pourSynchro === true;
  const tablesVoulues = synchro ? RECORD_TABLES.filter((t) => t !== 'jobs') : RECORD_TABLES;
  const kvVoulues = synchro ? BACKUP_KV_KEYS.filter((k) => !KV_PROPRES_A_L_APPAREIL.includes(k)) : BACKUP_KV_KEYS;

  // Lecture d'un seul tenant, puis conversion des fichiers hors transaction.
  const snapshot = await target.transaction('r', [target.kv, target.media, ...RECORD_TABLES.map((t) => target.table(t))], async () => {
    const tables: Record<string, unknown[]> = {};
    for (const t of tablesVoulues) tables[t] = await target.table(t).toArray();
    const kv = (await target.kv.bulkGet(kvVoulues)).filter((r): r is KVRecord => r !== undefined);
    const media = synchro ? [] : await target.media.toArray();
    return { tables, kv, media };
  });

  const chunks: Uint8Array[] = [];
  const mediaEntries: Array<z.infer<typeof manifestSchema>['media'][number]> = [];
  let offset = 0;
  for (const m of snapshot.media) {
    const bytes = new Uint8Array(await m.data.arrayBuffer());
    const { data: _data, ...record } = m;
    mediaEntries.push({ record, offset, length: bytes.byteLength });
    chunks.push(bytes);
    offset += bytes.byteLength;
  }

  const manifest: z.infer<typeof manifestSchema> = {
    dbVersion,
    createdAt: now,
    appVersion: __APP_VERSION__,
    tables: snapshot.tables,
    kv: snapshot.kv,
    media: mediaEntries,
  };
  const payload = packPayload(manifest, chunks);

  const kdf = newKdfParams(opts.iterations ?? DEFAULT_ITERATIONS);
  const iv = newIv();
  const header: BackupHeader = {
    app: 'VolleyTracker',
    format: FILE_FORMAT,
    createdAt: now,
    appVersion: __APP_VERSION__,
    dbVersion,
    kdf,
    iv: toBase64(iv),
  };
  const headerBytes = encodeHeader(header);
  const key = await deriveKey(passphrase, kdf);
  const ciphertext = await encryptBytes(key, payload, { iv, aad: headerBytes });
  const file = packFile(headerBytes, ciphertext);

  const counts = await countData(target);
  if (!synchro) {
    await target.kv.put({ key: LAST_BACKUP_KEY, value: { at: now, bytes: file.byteLength, counts }, updatedAt: now });
    void log('info', 'sauvegarde', `Sauvegarde créée (${file.byteLength} octets, ${counts.notes} notes)`);
  }
  const trie = (rows: unknown[], cle: string) =>
    [...rows].sort((a, b) => String((a as Record<string, unknown>)[cle]).localeCompare(String((b as Record<string, unknown>)[cle])));
  const empreinte = await sha256(
    jsonStable({
      tables: Object.fromEntries(Object.entries(snapshot.tables).map(([t, rows]) => [t, trie(rows, t === 'ficheUser' ? 'ficheId' : 'id')])),
      kv: trie(snapshot.kv, 'key'),
      media: mediaEntries.map((m) => m.record.id).sort(),
    }),
  );
  return {
    blob: new Blob([file], { type: 'application/octet-stream' }),
    fileName: backupFileName(now),
    bytes: file.byteLength,
    counts,
    empreinte,
  };
}

/** Date de la dernière sauvegarde faite sur cet appareil. */
export async function lastBackup(target: VolleyDB = defaultDb): Promise<{ at: number; bytes: number } | null> {
  const rec = await target.kv.get(LAST_BACKUP_KEY);
  const parsed = z.object({ at: z.number(), bytes: z.number() }).safeParse(rec?.value);
  return parsed.success ? parsed.data : null;
}

/** Lit l'en-tête d'un fichier choisi, sans phrase secrète : date et version, ou une erreur claire. */
export async function readBackupInfo(file: Blob, opts: { currentVersion?: number } = {}): Promise<BackupHeader> {
  const head = new Uint8Array(await file.slice(0, HEADER_PEEK_BYTES).arrayBuffer());
  const { header } = parseHeader(head);
  if (header.dbVersion > (opts.currentVersion ?? defaultDb.verno)) throw new BackupError('too-new');
  return header;
}

interface Contents {
  tables: Record<string, unknown[]>;
  kv: KVRecord[];
}

/**
 * Fait passer le contenu d'une sauvegarde ancienne par les migrations : il est chargé dans une base
 * temporaire à sa version d'origine, que l'on rouvre à la version actuelle, puis relu.
 */
async function upgradeContents(contents: Contents, fromVersion: number, migrations: readonly Migration[]): Promise<Contents> {
  const name = `volleytracker-import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const old = new VolleyDB(name, migrations.filter((m) => m.version <= fromVersion));
    await old.open();
    await old.transaction('rw', old.tables, async () => {
      for (const table of old.tables) {
        if (table.name === 'kv') await table.bulkPut(contents.kv);
        else if (contents.tables[table.name]) await table.bulkPut(contents.tables[table.name]!);
      }
    });
    old.close();
    const upgraded = new VolleyDB(name, migrations);
    await upgraded.open();
    const tables: Record<string, unknown[]> = {};
    for (const table of upgraded.tables) {
      if (table.name !== 'kv' && table.name !== 'logs' && table.name !== 'secrets') tables[table.name] = await table.toArray();
    }
    const kv = await upgraded.kv.toArray();
    upgraded.close();
    return { tables, kv };
  } finally {
    await Dexie.delete(name);
  }
}

const primaryKey = (table: DataTable, record: Record<string, unknown>) =>
  String(table === 'ficheUser' ? record.ficheId : record.id);

export async function importBackup(
  file: Blob,
  passphrase: string,
  opts: { target?: VolleyDB; migrations?: readonly Migration[] } = {},
): Promise<ImportSummary> {
  const target = opts.target ?? defaultDb;
  const migrations = opts.migrations ?? MIGRATIONS;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { header, headerBytes, ciphertext } = unpackFile(bytes);
  if (header.dbVersion > target.verno) throw new BackupError('too-new');

  let payload: Uint8Array<ArrayBuffer>;
  try {
    const key = await deriveKey(passphrase, header.kdf);
    payload = await decryptBytes(key, ciphertext, { iv: fromBase64(header.iv), aad: headerBytes });
  } catch (err) {
    if (err instanceof WrongSecretError) throw new BackupError('wrong-passphrase');
    throw err;
  }

  const unpacked = unpackPayload(payload);
  const parsed = manifestSchema.safeParse(unpacked.manifest);
  if (!parsed.success || parsed.data.dbVersion !== header.dbVersion) throw new BackupError('corrupt');
  const manifest = parsed.data;

  const tables: Record<string, unknown[]> = { ...manifest.tables };
  tables.media = manifest.media.map(({ record, offset, length }) => {
    if (offset + length > unpacked.body.byteLength) throw new BackupError('corrupt');
    const mimeType = typeof record.mimeType === 'string' ? record.mimeType : 'application/octet-stream';
    return { ...record, data: new Blob([unpacked.body.slice(offset, offset + length)], { type: mimeType }) };
  });
  let contents: Contents = { tables, kv: manifest.kv };
  if (manifest.dbVersion < target.verno) contents = await upgradeContents(contents, manifest.dbVersion, migrations);

  const summary = await merge(target, contents);
  const result: ImportSummary = { header, ...summary };
  void log(
    'info',
    'sauvegarde',
    `Sauvegarde du ${new Date(header.createdAt).toLocaleDateString('fr-FR')} restaurée : ${result.changed} éléments ajoutés ou mis à jour, ${result.invalid} ignorés`,
  );
  return result;
}

async function merge(target: VolleyDB, contents: Contents): Promise<Omit<ImportSummary, 'header'>> {
  const tables = {} as Record<DataTable, TableSummary>;
  const kvUpdated: string[] = [];
  const names = Object.keys(TABLE_SCHEMAS) as DataTable[];

  await target.transaction('rw', [target.kv, ...names.map((n) => target.table(n))], async () => {
    for (const name of names) {
      const s: TableSummary = { added: 0, updated: 0, kept: 0, invalid: 0 };
      tables[name] = s;
      const schema = TABLE_SCHEMAS[name];
      const incoming: Record<string, unknown>[] = [];
      for (const raw of contents.tables[name] ?? []) {
        const parsed = schema.safeParse(raw);
        if (parsed.success) incoming.push(parsed.data as Record<string, unknown>);
        else s.invalid++;
      }
      if (incoming.length === 0) continue;
      const table = target.table(name);
      const existing = (await table.bulkGet(incoming.map((r) => primaryKey(name, r)))) as Array<
        Record<string, unknown> | undefined
      >;
      const toPut: unknown[] = [];
      incoming.forEach((rec, i) => {
        const local = existing[i];
        if (!local) {
          toPut.push(name === 'jobs' ? releaseJob(rec as Job) : rec);
          s.added++;
        } else if (name !== 'media' && name !== 'jobs' && Number(rec.updatedAt) > Number(local.updatedAt)) {
          toPut.push(rec);
          s.updated++;
        } else {
          s.kept++;
        }
      });
      if (toPut.length > 0) await table.bulkPut(toPut);
    }

    for (const rec of contents.kv) {
      const validator = KV_VALIDATORS[rec.key];
      if (!validator || !validator.safeParse(rec.value).success) continue;
      const local = await target.kv.get(rec.key);
      if (!local || rec.updatedAt > local.updatedAt) {
        await target.kv.put(rec);
        kvUpdated.push(rec.key);
      }
    }
  });

  const all = Object.values(tables);
  return {
    tables,
    kvUpdated,
    changed: all.reduce((n, s) => n + s.added + s.updated, 0),
    invalid: all.reduce((n, s) => n + s.invalid, 0),
  };
}

/** Une tâche importée repart en attente, sans le verrou d'un onglet de l'autre appareil. */
function releaseJob(job: Job): Job {
  const { lease: _lease, ...rest } = job;
  return { ...rest, status: rest.status === 'en-cours' ? 'en-attente' : rest.status };
}
