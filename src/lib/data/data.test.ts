import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { sampleData } from '../../test/fixtures';
import { addDays, dayNumber, isoDay, weekStart } from './dates';
import { ficheId, idKind, newId } from './ids';
import {
  ficheSchema,
  fichePersoSchema,
  noteSchema,
  noteStatus,
  profilSchema,
  TABLE_SCHEMAS,
  type Note,
} from './schemas';

describe('identifiants', () => {
  it('perso : préfixe, triés dans l’ordre de création, jamais deux fois les mêmes', () => {
    const a = newId('note', 1_000);
    const b = newId('note', 2_000);
    expect(a).toMatch(/^n_[0-9a-z]{19}$/);
    expect(a < b).toBe(true);
    const many = new Set(Array.from({ length: 2_000 }, () => newId('chantier')));
    expect(many.size).toBe(2_000);
    expect(idKind(a)).toBe('note');
    expect(idKind(newId('fichePerso'))).toBe('fichePerso');
  });

  it('fiche de la base : le même identifiant à chaque reconstruction', async () => {
    const id = await ficheId('free-exercise-db', 'Barbell_Squat');
    expect(id).toMatch(/^f_[0-9a-z]{16}$/);
    expect(await ficheId('Free-Exercise-DB ', 'Barbell_Squat')).toBe(id);
    expect(await ficheId('free-exercise-db', 'barbell_squat')).not.toBe(id);
    expect(await ficheId('wger', 'Barbell_Squat')).not.toBe(id);
    // Valeur figée : si elle change, tous les favoris et liens casseraient.
    expect(id).toMatchInlineSnapshot(`"f_jc46b1prk1mayjwe"`);
    expect(idKind(id)).toBe('fiche');
  });
});

describe('dates', () => {
  it('jour local, décalages et lundi de la semaine', () => {
    expect(isoDay(new Date(2026, 11, 16, 23, 59))).toBe('2026-12-16');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayNumber('2026-12-17') - dayNumber('2026-12-16')).toBe(1);
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
  });
});

describe('schémas', () => {
  it('le jeu de données d’exemple respecte tout le contrat', () => {
    const data = sampleData();
    for (const [table, rows] of Object.entries(data)) {
      const schema = TABLE_SCHEMAS[table as keyof typeof TABLE_SCHEMAS];
      for (const row of rows) expect(schema.safeParse(row).success, table).toBe(true);
    }
  });

  it('une note minimale reçoit ses valeurs par défaut', () => {
    const note = noteSchema.parse({ id: 'n_1', createdAt: 1, updatedAt: 1, day: '2026-12-16', text: 'Salut' });
    expect(note).toMatchObject({
      kind: 'rapide',
      edited: false,
      pipeline: { transcription: 'sans-objet', analyse: 'en-attente' },
      sujets: [],
      tags: [],
      links: { fiches: [], chantiers: [] },
    });
  });

  it('une valeur inconnue d’une liste fermée retombe sur une valeur sûre au lieu de tout casser', () => {
    const note = noteSchema.parse({
      id: 'n_1',
      createdAt: 1,
      updatedAt: 1,
      day: '2026-12-16',
      text: 'x',
      kind: 'inconnu',
      sujets: ['service', 'sujet-futur'],
      analysis: {
        at: 1,
        provider: 'gemini',
        model: 'm',
        promptVersion: 1,
        segments: [{ etiquette: 'nouvelle', sujet: 'reception', locuteur: 'arbitre', citation: 'x' }],
      },
    });
    expect(note.kind).toBe('rapide');
    expect(note.sujets).toEqual(['service', 'autre']);
    expect(note.analysis?.segments[0]).toMatchObject({ etiquette: 'affirmation', locuteur: 'moi' });
  });

  it('refuse un jour mal écrit ou un identifiant de fiche invalide', () => {
    expect(noteSchema.safeParse({ id: 'n_1', createdAt: 1, updatedAt: 1, day: '16/12/2026', text: '' }).success).toBe(false);
    const base = sampleData().fichesPerso[0]!;
    expect(fichePersoSchema.safeParse({ ...base, id: 'f_pasperso' }).success).toBe(false);
  });

  it('une fiche de la base doit citer sa source', () => {
    const { createdAt: _c, updatedAt: _u, ...fiche } = sampleData().fichesPerso[0]!;
    const base = { ...fiche, id: 'f_abcdefgh12345678', verification: 'generee' as const };
    expect(ficheSchema.safeParse(base).success).toBe(true);
    const sansSource = ficheSchema.safeParse({ ...base, sources: [] });
    expect(sansSource.success).toBe(false);
  });

  it('état affiché d’une note', () => {
    const n = (pipeline: Note['pipeline']) => noteStatus({ ...sampleData().notes[0]!, pipeline });
    expect(n({ transcription: 'en-attente', analyse: 'en-attente' })).toBe('en-attente');
    expect(n({ transcription: 'faite', analyse: 'en-attente' })).toBe('transcrite');
    expect(n({ transcription: 'faite', analyse: 'faite' })).toBe('analysee');
    expect(n({ transcription: 'sans-objet', analyse: 'en-attente' })).toBe('enregistree');
    expect(n({ transcription: 'echec', analyse: 'en-attente' })).toBe('echec');
  });

  it('profil : valeurs sûres par défaut', () => {
    expect(profilSchema.parse({})).toEqual({ presentation: '', niveau: 'debutant', pratique: 'indoor', postes: [] });
  });
});

describe('contrat figé', () => {
  const contract = { ...TABLE_SCHEMAS, fiche: ficheSchema, profil: profilSchema };
  for (const [name, schema] of Object.entries(contract)) {
    it(`${name} : forme identique à docs/contrat/${name}.schema.json`, async () => {
      const json = z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' });
      await expect(`${JSON.stringify(json, null, 2)}\n`).toMatchFileSnapshot(`../../../docs/contrat/${name}.schema.json`);
    });
  }
});
