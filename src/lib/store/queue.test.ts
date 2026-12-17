import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { claimNext, complete, enqueue, fail, LEASE_MS, MAX_ATTEMPTS, renew, retryPlan, wakeUp } from './queue';

const T = 1_800_000_000_000;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('file d’attente des tâches IA', () => {
  it('n’ajoute pas deux fois la même tâche', async () => {
    const a = await enqueue('analyse', 'n_1', T);
    const b = await enqueue('analyse', 'n_1', T + 5);
    expect(b.id).toBe(a.id);
    await enqueue('transcription', 'n_1', T);
    expect(await db.jobs.count()).toBe(2);
  });

  it('une tâche déjà en cours : la nouvelle passe après elle ; une tâche repoussée est avancée', async () => {
    const first = await enqueue('analyse', 'n_1', T);
    await claimNext('A', { now: T });
    const second = await enqueue('analyse', 'n_1', T + 10);
    expect(second.id).not.toBe(first.id);
    expect(await db.jobs.count()).toBe(2);
    await fail(first.id, 'A', { kind: 'offline', message: 'hors ligne' }, T + 20);
    const pushed = await db.jobs.get(first.id);
    expect(pushed?.notBefore).toBe(T + 60_020);
    await db.jobs.delete(second.id);
    const again = await enqueue('analyse', 'n_1', T + 30);
    expect(again).toMatchObject({ id: first.id, notBefore: T + 30 });
  });

  it('deux onglets en même temps : un seul prend la tâche', async () => {
    await enqueue('analyse', 'n_1', T);
    const [a, b] = await Promise.all([claimNext('onglet-A', { now: T }), claimNext('onglet-B', { now: T })]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    const winner = (a ?? b)!;
    expect(winner.status).toBe('en-cours');
    expect(winner.lease?.until).toBe(T + LEASE_MS);
  });

  it('un onglet fermé en pleine tâche : le verrou expire et un autre la reprend', async () => {
    await enqueue('analyse', 'n_1', T);
    const first = await claimNext('onglet-A', { now: T });
    expect(await claimNext('onglet-B', { now: T + LEASE_MS - 1 })).toBeNull();
    const second = await claimNext('onglet-B', { now: T + LEASE_MS });
    expect(second?.id).toBe(first?.id);
    // L'onglet A revient trop tard : son résultat est refusé.
    expect(await complete(first!.id, 'onglet-A')).toBe(false);
    expect(await renew(first!.id, 'onglet-A', T + LEASE_MS)).toBe(false);
    expect(await complete(first!.id, 'onglet-B')).toBe(true);
    expect(await db.jobs.count()).toBe(0);
  });

  it('quota atteint : attend le délai indiqué sans compter d’essai', async () => {
    const job = await enqueue('analyse', 'n_1', T);
    await claimNext('A', { now: T });
    await fail(job.id, 'A', { kind: 'quota', message: 'Quota', retryAfterMs: 3_600_000 }, T);
    const after = await db.jobs.get(job.id);
    expect(after).toMatchObject({ status: 'en-attente', attempts: 0, notBefore: T + 3_600_000 });
    expect(after?.lease).toBeUndefined();
    expect(after?.lastError?.kind).toBe('quota');
    expect(await claimNext('A', { now: T + 60_000 })).toBeNull();
    expect(await claimNext('A', { now: T + 3_600_000 })).not.toBeNull();
  });

  it('pannes répétées : essais espacés, puis échec définitif', async () => {
    const job = await enqueue('transcription', 'n_1', T);
    let now = T;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const claimed = await claimNext('A', { now });
      expect(claimed?.id).toBe(job.id);
      await fail(job.id, 'A', { kind: 'server', message: '503' }, now);
      const after = await db.jobs.get(job.id);
      if (i < MAX_ATTEMPTS - 1) {
        expect(after?.notBefore).toBe(now + Math.min(30_000 * 2 ** i, 3_600_000));
        now = after!.notBefore;
      } else {
        expect(after?.status).toBe('echec');
      }
    }
    expect(await claimNext('A', { now: now + 10 * 3_600_000 })).toBeNull();
    // « Réessayer » la relance de zéro.
    expect(await wakeUp({ now, includeFailed: true })).toBe(1);
    expect(await db.jobs.get(job.id)).toMatchObject({ status: 'en-attente', attempts: 0, notBefore: now });
  });

  it('retour du réseau ou clé ajoutée : les tâches en attente repartent tout de suite', async () => {
    const job = await enqueue('analyse', 'n_1', T);
    await claimNext('A', { now: T });
    await fail(job.id, 'A', { kind: 'offline', message: 'Hors ligne' }, T);
    expect(await claimNext('A', { now: T + 1_000 })).toBeNull();
    await wakeUp({ now: T + 1_000 });
    expect((await claimNext('A', { now: T + 1_000 }))?.id).toBe(job.id);
  });

  it('plan de réessai par type d’erreur', () => {
    expect(retryPlan({ kind: 'offline', message: '' }, 0)).toEqual({ delayMs: 60_000, counts: false, giveUp: false });
    expect(retryPlan({ kind: 'no-key', message: '' }, 9)).toMatchObject({ counts: false, giveUp: false });
    expect(retryPlan({ kind: 'quota', message: '', retryAfterMs: 5_000 }, 0).delayMs).toBe(60_000);
    expect(retryPlan({ kind: 'invalid-output', message: '' }, 2)).toMatchObject({ counts: true, giveUp: true });
    expect(retryPlan({ kind: 'timeout', message: '' }, 10).delayMs).toBe(3_600_000);
    expect(retryPlan({ kind: 'bug-inconnu', message: '' }, 0)).toMatchObject({ counts: true, giveUp: false });
  });
});
