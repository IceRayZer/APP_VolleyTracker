import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { chantiers, notes, nextStamp } from './entities';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('données perso', () => {
  it('crée, relit, modifie et supprime en douceur une note', async () => {
    const created = await notes.create({ day: '2026-12-16', text: 'Première note', kind: 'rapide' });
    expect(created.id).toMatch(/^n_/);
    expect(created.pipeline).toEqual({ transcription: 'sans-objet', analyse: 'en-attente' });
    expect(await notes.get(created.id)).toEqual(created);

    const updated = await notes.update(created.id, { text: 'Corrigée', edited: true });
    expect(updated.text).toBe('Corrigée');
    expect(updated.createdAt).toBe(created.createdAt);
    expect(updated.updatedAt).toBeGreaterThan(created.updatedAt);

    await notes.remove(created.id);
    expect(await notes.get(created.id)).toBeUndefined();
    const tomb = await notes.get(created.id, { includeDeleted: true });
    expect(tomb?.deletedAt).toBe(tomb?.updatedAt);
    expect(await notes.all()).toEqual([]);
    expect(await notes.all({ includeDeleted: true })).toHaveLength(1);
  });

  it('refuse d’écrire ce qui sort du contrat', async () => {
    await expect(chantiers.create({ titre: '', sujet: 'service', statut: 'actif', priorite: 1, origine: 'moi' })).rejects.toThrow();
    await expect(chantiers.create({ titre: 'Service', sujet: 'service', statut: 'actif', priorite: 12, origine: 'moi' })).rejects.toThrow();
    expect(await db.chantiers.count()).toBe(0);
  });

  it('laisse de côté un élément abîmé sans l’effacer', async () => {
    const ok = await notes.create({ day: '2026-12-16', text: 'OK' });
    await db.notes.put({ id: 'n_abime', createdAt: 1, updatedAt: 1, day: 'hier', text: 42 } as never);
    expect((await notes.all()).map((n) => n.id)).toEqual([ok.id]);
    expect(await notes.get('n_abime')).toBeUndefined();
    expect(await db.notes.get('n_abime')).toBeDefined();
  });

  it('la date de modification avance toujours, même deux fois dans la même milliseconde', () => {
    const future = Date.now() + 60_000;
    expect(nextStamp(future)).toBe(future + 1);
    expect(nextStamp()).toBeLessThanOrEqual(Date.now());
  });
});
