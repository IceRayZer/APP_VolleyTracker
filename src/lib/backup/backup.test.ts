import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AUDIO_BYTES, blobBytes, FAKE_V3, sampleData, V1_KV, V1_SECRETS } from '../../test/fixtures';
import { VolleyDB } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { countData, exportBackup, importBackup, lastBackup, readBackupInfo } from './backup';
import { BackupError } from './format';

const FAST = 1_000;
const PHRASE = 'ballon jaune au filet';
let counter = 0;
const opened: VolleyDB[] = [];
const names: string[] = [];

async function device(migrations = MIGRATIONS) {
  const name = `backup-test-${++counter}`;
  names.push(name);
  const db = new VolleyDB(name, migrations);
  opened.push(db);
  await db.open();
  return db;
}

async function filled() {
  const db = await device();
  await db.kv.bulkPut(V1_KV);
  await db.secrets.bulkPut(V1_SECRETS);
  const data = sampleData();
  for (const [table, rows] of Object.entries(data)) await db.table(table).bulkPut(rows);
  return { db, data };
}

afterEach(async () => {
  for (const db of opened.splice(0)) db.close();
  for (const name of names.splice(0)) await Dexie.delete(name);
});

async function bytesOf(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

describe('sauvegarde chiffrée', () => {
  it('aller-retour complet vers un nouvel appareil, audio compris, sans les clés IA', async () => {
    const { db: phone, data } = await filled();
    const out = await exportBackup(PHRASE, { iterations: FAST, target: phone });
    expect(out.fileName).toMatch(/^volleytracker-sauvegarde-\d{4}-\d{2}-\d{2}\.vtbak$/);
    expect(out.counts).toMatchObject({ notes: 1, audios: 1, fichesPerso: 1, favoris: 1, chantiers: 1, seances: 1, programmes: 1 });
    expect((await lastBackup(phone))?.bytes).toBe(out.bytes);

    // Rien de lisible dans le fichier : ni le texte des notes, ni les clés.
    const raw = new TextDecoder().decode(await bytesOf(out.blob));
    expect(raw).not.toContain('réception');
    expect(raw).not.toContain('gsk_');

    const computer = await device();
    const summary = await importBackup(out.blob, PHRASE, { target: computer });
    expect(summary.tables.notes).toEqual({ added: 2, updated: 0, kept: 0, invalid: 0 });
    expect(summary.invalid).toBe(0);
    expect(summary.kvUpdated.sort()).toEqual(['banc-dictee', 'settings']);

    expect(await computer.notes.orderBy('id').toArray()).toEqual(data.notes);
    for (const t of ['fichesPerso', 'ficheUser', 'chantiers', 'seances', 'programmes'] as const) {
      expect(await computer.table(t).toArray(), t).toEqual(data[t]);
    }
    const [media] = await computer.media.toArray();
    expect(await blobBytes(media!.data)).toEqual(Array.from(AUDIO_BYTES));
    expect(media!.data.type).toBe('audio/webm;codecs=opus');
    // La tâche en cours sur le téléphone repart en attente, sans son verrou.
    const [job] = await computer.jobs.toArray();
    expect(job?.status).toBe('en-attente');
    expect(job?.lease).toBeUndefined();

    // Jamais de clé ni de verrou dans la sauvegarde.
    expect(await computer.secrets.count()).toBe(0);
    expect(await computer.kv.get('vault')).toBeUndefined();
    expect(await countData(computer)).toEqual(out.counts);
  });

  it('fusion : la version la plus récente de chaque élément gagne, rien n’est effacé', async () => {
    const { db: phone, data } = await filled();
    const out = await exportBackup(PHRASE, { iterations: FAST, target: phone });

    const computer = await device();
    const [note, deleted] = data.notes;
    await computer.notes.put({ ...note!, text: 'Version plus récente sur l’ordi', updatedAt: note!.updatedAt + 1_000 });
    await computer.notes.put({ ...deleted!, deletedAt: undefined, updatedAt: deleted!.updatedAt - 50 });
    await computer.chantiers.put({ ...data.chantiers[0]!, titre: 'Ancien titre', updatedAt: data.chantiers[0]!.updatedAt - 1 });
    await computer.notes.put({ ...note!, id: 'n_seulement-sur-ordi' });

    const summary = await importBackup(out.blob, PHRASE, { target: computer });
    expect(summary.tables.notes).toEqual({ added: 0, updated: 1, kept: 1, invalid: 0 });
    expect(summary.tables.chantiers).toEqual({ added: 0, updated: 1, kept: 0, invalid: 0 });
    expect((await computer.notes.get(note!.id))?.text).toBe('Version plus récente sur l’ordi');
    // La suppression faite sur le téléphone, plus récente, passe sur l'ordi.
    expect((await computer.notes.get(deleted!.id))?.deletedAt).toBe(deleted!.deletedAt);
    expect((await computer.chantiers.toArray())[0]?.titre).toBe(data.chantiers[0]!.titre);
    expect(await computer.notes.get('n_seulement-sur-ordi')).toBeDefined();

    // Restaurer deux fois ne change plus rien.
    const again = await importBackup(out.blob, PHRASE, { target: computer });
    expect(again.changed).toBe(0);
  });

  it('mauvaise phrase secrète, fichier modifié ou étranger : message clair, base intacte', async () => {
    const { db: phone } = await filled();
    const out = await exportBackup(PHRASE, { iterations: FAST, target: phone });
    const computer = await device();

    await expect(importBackup(out.blob, 'pas la bonne phrase', { target: computer })).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });

    // En-tête modifié (date changée) : l'authentification AES-GCM échoue.
    const bytes = await bytesOf(out.blob);
    const text = new TextDecoder('latin1').decode(bytes);
    const at = text.indexOf('"createdAt":') + '"createdAt":'.length;
    bytes[at] = bytes[at] === 0x31 ? 0x32 : 0x31;
    await expect(importBackup(new Blob([bytes]), PHRASE, { target: computer })).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });

    await expect(importBackup(new Blob(['{"pas":"une sauvegarde"}']), PHRASE, { target: computer })).rejects.toMatchObject({
      code: 'not-a-backup',
    });
    await expect(readBackupInfo(new Blob([new Uint8Array(3)]))).rejects.toBeInstanceOf(BackupError);
    expect(await computer.notes.count()).toBe(0);
  });

  it('refuse une phrase trop courte', async () => {
    const db = await device();
    await expect(exportBackup('court', { iterations: FAST, target: db })).rejects.toMatchObject({
      code: 'passphrase-too-short',
    });
  });

  it('montre la date et la version avant de demander la phrase ; refuse une sauvegarde plus récente que l’app', async () => {
    const newer = await device([...MIGRATIONS, FAKE_V3]);
    await newer.notes.put(sampleData().notes[0]!);
    const out = await exportBackup(PHRASE, { iterations: FAST, now: Date.UTC(2026, 11, 16), target: newer });

    const info = await readBackupInfo(out.blob, { currentVersion: 3 });
    expect(info).toMatchObject({ app: 'VolleyTracker', dbVersion: 3, createdAt: Date.UTC(2026, 11, 16) });

    const older = await device();
    await expect(readBackupInfo(out.blob, { currentVersion: older.verno })).rejects.toMatchObject({ code: 'too-new' });
    await expect(importBackup(out.blob, PHRASE, { target: older })).rejects.toMatchObject({ code: 'too-new' });
  });

  it('une sauvegarde d’une version plus ancienne passe par les migrations avant la fusion', async () => {
    const { db: oldPhone, data } = await filled();
    const out = await exportBackup(PHRASE, { iterations: FAST, target: oldPhone });

    const newApp = await device([...MIGRATIONS, FAKE_V3]);
    const summary = await importBackup(out.blob, PHRASE, { target: newApp, migrations: [...MIGRATIONS, FAKE_V3] });
    expect(summary.header.dbVersion).toBe(2);
    expect(summary.tables.notes.added).toBe(2);
    const notes = await newApp.notes.orderBy('id').toArray();
    expect(notes[0]?.tags).toEqual(['entraînement', 'v3']);
    expect((await newApp.chantiers.toArray())[0]?.description).toBe('Ajouté par la v3');
    const [media] = await newApp.media.toArray();
    expect(await blobBytes(media!.data)).toEqual(Array.from(AUDIO_BYTES));
    expect(await newApp.seances.toArray()).toEqual(data.seances);
    // La base temporaire de conversion est supprimée.
    expect((await Dexie.getDatabaseNames()).filter((n) => n.startsWith('volleytracker-import'))).toEqual([]);
  });

  it('les éléments abîmés d’une sauvegarde sont comptés et ignorés, le reste passe', async () => {
    const { db: phone } = await filled();
    await phone.notes.put({ id: 'n_abime', createdAt: 1, updatedAt: 1, day: 'hier', text: 42 } as never);
    const out = await exportBackup(PHRASE, { iterations: FAST, target: phone });
    const computer = await device();
    const summary = await importBackup(out.blob, PHRASE, { target: computer });
    expect(summary.tables.notes).toEqual({ added: 2, updated: 0, kept: 0, invalid: 1 });
    expect(summary.invalid).toBe(1);
  });
});
