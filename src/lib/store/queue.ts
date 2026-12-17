import Dexie from 'dexie';
import { jobSchema, type Job, type JobKind } from '../data/schemas';
import { newId } from '../data/ids';
import { db } from './db';

/**
 * File d'attente des tâches IA (transcription, analyse, synthèse, programme).
 *
 * Tout ce qui attend le réseau, une clé ou la fin d'un quota part ici et repart tout seul.
 * Un verrou avec expiration garantit qu'une tâche n'est traitée qu'une fois, même avec deux
 * onglets ouverts ; si un onglet se ferme en pleine tâche, le verrou expire et un autre la reprend.
 */

export const LEASE_MS = 2 * 60_000;
export const MAX_ATTEMPTS = 6;
const MAX_ATTEMPTS_DETERMINISTIC = 3;

export interface JobFailure {
  /** Type d'erreur (celui de AIError, ou « unknown »). */
  kind: string;
  message: string;
  /** Délai conseillé par le service, en millisecondes. */
  retryAfterMs?: number;
}

export interface RetryPlan {
  delayMs: number;
  /** L'échec compte-t-il comme un essai ? Attendre le réseau, une clé ou un quota ne compte pas. */
  counts: boolean;
  /** Abandon : la tâche passe en échec et attend un « Réessayer » de ta part. */
  giveUp: boolean;
}

/** Que faire après un échec, selon son type et le nombre d'essais déjà faits. */
export function retryPlan(failure: JobFailure, attempts: number): RetryPlan {
  const plan = (delayMs: number, counts: boolean, max = MAX_ATTEMPTS): RetryPlan => ({
    delayMs,
    counts,
    giveUp: counts && attempts + 1 >= max,
  });
  switch (failure.kind) {
    case 'offline':
      return plan(60_000, false);
    case 'no-key':
    case 'locked':
      return plan(30 * 60_000, false);
    case 'quota':
      return plan(Math.max(failure.retryAfterMs ?? 0, 60_000), false);
    case 'aborted':
      return plan(0, false);
    case 'timeout':
    case 'network':
    case 'server':
      return plan(Math.min(30_000 * 2 ** attempts, 60 * 60_000), true);
    case 'auth':
    case 'model-not-found':
      return plan(30 * 60_000, true);
    case 'bad-request':
    case 'blocked':
    case 'invalid-output':
      return plan(5 * 60_000, true, MAX_ATTEMPTS_DETERMINISTIC);
    default:
      return plan(5 * 60_000, true);
  }
}

/**
 * Ajoute une tâche, sauf si la même (même type, même élément) attend déjà : elle est alors
 * avancée à maintenant. Si la même tâche est en cours, une nouvelle passe après elle
 * (la note a changé pendant son analyse) ; une tâche en échec est remplacée.
 */
export async function enqueue(kind: JobKind, targetId: string, now = Date.now()): Promise<Job> {
  return db.transaction('rw', db.jobs, async () => {
    const existing = await db.jobs.where('[kind+targetId]').equals([kind, targetId]).toArray();
    const waiting = existing.find((j) => j.status === 'en-attente');
    if (waiting) {
      if (waiting.notBefore <= now) return waiting;
      const sooner: Job = { ...waiting, notBefore: now, updatedAt: now };
      await db.jobs.put(sooner);
      return sooner;
    }
    for (const j of existing) if (j.status === 'echec') await db.jobs.delete(j.id);
    const job = jobSchema.parse({
      id: newId('job', now),
      createdAt: now,
      updatedAt: now,
      kind,
      targetId,
      status: 'en-attente',
      attempts: 0,
      notBefore: now,
    });
    await db.jobs.add(job);
    return job;
  });
}

/**
 * Prend la prochaine tâche prête et la verrouille pour `owner` (un onglet).
 * Renvoie null s'il n'y a rien à faire maintenant.
 */
export async function claimNext(
  owner: string,
  opts: { now?: number; leaseMs?: number; kinds?: readonly JobKind[] } = {},
): Promise<Job | null> {
  const now = opts.now ?? Date.now();
  const leaseMs = opts.leaseMs ?? LEASE_MS;
  return db.transaction('rw', db.jobs, async () => {
    const ready = await db.jobs
      .where('[status+notBefore]')
      .between(['en-attente', Dexie.minKey], ['en-attente', now], true, true)
      .toArray();
    const abandoned = await db.jobs
      .where('[status+notBefore]')
      .between(['en-cours', Dexie.minKey], ['en-cours', Dexie.maxKey], true, true)
      .filter((j) => (j.lease?.until ?? 0) <= now)
      .toArray();
    const candidates = [...ready, ...abandoned]
      .filter((j) => !opts.kinds || opts.kinds.includes(j.kind))
      .sort((a, b) => a.notBefore - b.notBefore || a.createdAt - b.createdAt);
    const job = candidates[0];
    if (!job) return null;
    const claimed: Job = { ...job, status: 'en-cours', lease: { owner, until: now + leaseMs }, updatedAt: now };
    await db.jobs.put(claimed);
    return claimed;
  });
}

async function withOwnedJob(id: string, owner: string, fn: (job: Job) => Promise<void>): Promise<boolean> {
  return db.transaction('rw', db.jobs, async () => {
    const job = await db.jobs.get(id);
    if (!job || job.status !== 'en-cours' || job.lease?.owner !== owner) return false;
    await fn(job);
    return true;
  });
}

/** Prolonge le verrou d'une longue tâche. Faux si un autre onglet l'a reprise entre-temps. */
export function renew(id: string, owner: string, now = Date.now(), leaseMs = LEASE_MS): Promise<boolean> {
  return withOwnedJob(id, owner, async (job) => {
    await db.jobs.put({ ...job, lease: { owner, until: now + leaseMs }, updatedAt: now });
  });
}

/** Tâche terminée : elle sort de la file. Faux si le verrou avait expiré et qu'un autre l'a reprise. */
export function complete(id: string, owner: string): Promise<boolean> {
  return withOwnedJob(id, owner, async () => {
    await db.jobs.delete(id);
  });
}

/** Tâche en échec : replanifiée selon retryPlan, ou mise en échec définitif. */
export function fail(id: string, owner: string, failure: JobFailure, now = Date.now()): Promise<boolean> {
  return withOwnedJob(id, owner, async (job) => {
    const plan = retryPlan(failure, job.attempts);
    const { lease: _lease, ...rest } = job;
    await db.jobs.put({
      ...rest,
      status: plan.giveUp ? 'echec' : 'en-attente',
      attempts: job.attempts + (plan.counts ? 1 : 0),
      notBefore: now + plan.delayMs,
      lastError: { kind: failure.kind, message: failure.message.slice(0, 300), at: now },
      updatedAt: now,
    });
  });
}

/**
 * Relance tout de suite les tâches en attente (retour du réseau, clé ajoutée ou déverrouillée,
 * bouton « Réessayer ») ; avec `includeFailed`, les tâches en échec repartent de zéro.
 */
export async function wakeUp(opts: { now?: number; includeFailed?: boolean } = {}): Promise<number> {
  const now = opts.now ?? Date.now();
  return db.transaction('rw', db.jobs, async () => {
    let count = 0;
    await db.jobs.toCollection().modify((job) => {
      if (job.status === 'en-attente' && job.notBefore > now) {
        job.notBefore = now;
        job.updatedAt = now;
        count++;
      } else if (job.status === 'echec' && opts.includeFailed) {
        job.status = 'en-attente';
        job.attempts = 0;
        job.notBefore = now;
        job.updatedAt = now;
        count++;
      }
    });
    return count;
  });
}

export async function pendingJobs(): Promise<Job[]> {
  return db.jobs.toArray();
}
