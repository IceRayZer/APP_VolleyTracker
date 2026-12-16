import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { TABLE_SCHEMAS, type DataTable } from '../data/schemas';
import {
  AUDIO_BYTES,
  blobBytes,
  FAKE_V3,
  sampleData,
  V1_KV,
  V1_LOGS,
  V1_SECRETS,
} from '../../test/fixtures';
import { VolleyDB } from './db';
import { checkIntegrity } from './integrity';
import { DB_VERSION, MIGRATIONS } from './migrations';

let counter = 0;
const opened: VolleyDB[] = [];
const names: string[] = [];

function freshName() {
  const name = `migration-test-${++counter}`;
  names.push(name);
  return name;
}

function openDb(name: string, migrations = MIGRATIONS) {
  const db = new VolleyDB(name, migrations);
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) db.close();
  for (const name of names.splice(0)) await Dexie.delete(name);
});

async function fillV1(name: string) {
  const v1 = openDb(name, MIGRATIONS.slice(0, 1));
  await v1.open();
  await v1.kv.bulkPut(V1_KV);
  await v1.secrets.bulkPut(V1_SECRETS);
  await v1.logs.bulkAdd(V1_LOGS);
  v1.close();
}

async function fillV2(name: string) {
  const v2 = openDb(name, MIGRATIONS);
  await v2.open();
  await v2.kv.bulkPut(V1_KV);
  await v2.secrets.bulkPut(V1_SECRETS);
  await v2.logs.bulkAdd(V1_LOGS);
  const data = sampleData();
  for (const [table, rows] of Object.entries(data)) await v2.table(table).bulkPut(rows);
  v2.close();
  return data;
}

async function expectV1DataIntact(db: VolleyDB) {
  expect(await db.kv.orderBy('key').toArray()).toEqual([...V1_KV].sort((a, b) => a.key.localeCompare(b.key)));
  expect(await db.secrets.orderBy('id').toArray()).toEqual(V1_SECRETS);
  const logs = await db.logs.orderBy('at').toArray();
  expect(logs.map(({ id: _id, ...rest }) => rest)).toEqual(V1_LOGS);
}

describe('liste des migrations', () => {
  it('commence à 1, sans trou ni doublon, et finit à la version de la base', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(DB_VERSION).toBe(MIGRATIONS.length);
    for (const m of MIGRATIONS) expect(m.description.length).toBeGreaterThan(10);
  });

  it('une table pour chaque schéma du contrat de données', () => {
    const declared = new Set(MIGRATIONS.flatMap((m) => Object.keys(m.stores)));
    for (const table of Object.keys(TABLE_SCHEMAS)) expect(declared.has(table)).toBe(true);
  });

  it('les versions publiées ne changent plus (forme figée dans docs/contrat)', async () => {
    const frozen = MIGRATIONS.map(({ version, description, stores, upgrade }) => ({
      version,
      description,
      stores,
      transformation: Boolean(upgrade),
    }));
    await expect(`${JSON.stringify(frozen, null, 2)}\n`).toMatchFileSnapshot('../../../docs/contrat/migrations.json');
  });
});

describe('mise à jour de la base', () => {
  it('v1 (socle) → v2 : réglages, clés et journal technique intacts, nouvelles tables vides', async () => {
    const name = freshName();
    await fillV1(name);
    const db = openDb(name);
    await db.open();
    expect(db.verno).toBe(2);
    await expectV1DataIntact(db);
    for (const table of Object.keys(TABLE_SCHEMAS)) expect(await db.table(table).count()).toBe(0);
  });

  it('fausse mise à jour v2 → v3 : toutes les données restent là et la transformation est faite', async () => {
    const name = freshName();
    const before = await fillV2(name);
    const db = openDb(name, [...MIGRATIONS, FAKE_V3]);
    await db.open();
    expect(db.verno).toBe(3);

    await expectV1DataIntact(db);
    for (const [table, rows] of Object.entries(before) as Array<[DataTable, Array<Record<string, unknown>>]>) {
      expect(await db.table(table).count(), table).toBe(rows.length);
    }

    // Notes : même contenu, étiquettes passées en minuscules avec « v3 » en plus.
    const notes = await db.notes.orderBy('id').toArray();
    expect(notes.map(({ tags, ...rest }) => ({ ...rest }))).toEqual(before.notes.map(({ tags, ...rest }) => ({ ...rest })));
    expect(notes[0]?.tags).toEqual(['entraînement', 'v3']);
    expect(notes[1]?.tags).toEqual(['v3']);
    // Le nouvel index marche.
    expect(await db.notes.where('createdAt').above(0).count()).toBe(2);

    // Chantiers : la description manquante est ajoutée, rien d'autre ne bouge.
    const [chantier] = await db.chantiers.toArray();
    expect(chantier).toEqual({ ...before.chantiers[0], description: 'Ajouté par la v3' });

    // Les autres tables sont identiques, audio compris, à l'octet près.
    for (const table of ['fichesPerso', 'ficheUser', 'seances', 'programmes', 'jobs'] as const) {
      expect(await db.table(table).toArray(), table).toEqual(before[table]);
    }
    const [media] = await db.media.toArray();
    expect(await blobBytes(media!.data)).toEqual(Array.from(AUDIO_BYTES));
    expect(media!.data.type).toBe('audio/webm;codecs=opus');

    // Tout respecte encore le contrat de données.
    for (const row of await checkIntegrity(db)) expect(row.invalid, row.table).toBe(0);
  });

  it('un appareil resté en v1 passe directement en v3 sans rien perdre', async () => {
    const name = freshName();
    await fillV1(name);
    const db = openDb(name, [...MIGRATIONS, FAKE_V3]);
    await db.open();
    expect(db.verno).toBe(3);
    await expectV1DataIntact(db);
  });

  it('l’ancien onglet est prévenu et se ferme quand une version plus récente ouvre la base', async () => {
    const name = freshName();
    const old = openDb(name);
    await old.open();
    const newer = openDb(name, [...MIGRATIONS, FAKE_V3]);
    await newer.open();
    expect(old.isOpen()).toBe(false);
    expect(newer.verno).toBe(3);
  });
});
