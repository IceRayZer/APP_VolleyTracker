import { AIError } from '../ai/errors';
import type { Job, JobKind } from '../data/schemas';
import {
  claimNext,
  complete,
  fail,
  LEASE_MS,
  renew,
  retryPlan,
  type JobFailure,
} from '../store/queue';

/**
 * Moteur de la file d'attente : prend les tâches prêtes une par une et les traite.
 * Une tâche qui échoue est replanifiée selon son type d'erreur (réseau, quota, clé…) ;
 * après trop d'échecs, elle passe en échec et attend ton « Réessayer ».
 */

export type JobHandler = (job: Job, ctx: { signal: AbortSignal }) => Promise<void>;

export interface WorkerDeps {
  /** Identifiant de cet onglet (verrou des tâches). */
  owner: string;
  handlers: Partial<Record<JobKind, JobHandler>>;
  /** La tâche est abandonnée après trop d'échecs. */
  onGiveUp?(job: Job, failure: JobFailure): Promise<void>;
  log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void;
  now?(): number;
  leaseMs?: number;
}

export function toFailure(err: unknown): JobFailure {
  if (err instanceof AIError) {
    return {
      kind: err.kind,
      message: err.message,
      ...(err.retryAfterMs === undefined ? {} : { retryAfterMs: err.retryAfterMs }),
    };
  }
  return { kind: 'unknown', message: err instanceof Error ? err.message : String(err) };
}

/** Garde-fou : une seule vidange ne traite pas plus de tâches que ça d'affilée. */
const MAX_PER_DRAIN = 50;

export interface QueueWorker {
  /** Traite tout ce qui est prêt ; si une vidange tourne déjà, elle repassera une fois de plus. */
  drain(): Promise<void>;
  /** Interrompt la tâche en cours (onglet fermé, tests). */
  abort(): void;
  readonly busy: boolean;
}

export function createQueueWorker(deps: WorkerDeps): QueueWorker {
  const now = deps.now ?? (() => Date.now());
  const leaseMs = deps.leaseMs ?? LEASE_MS;
  const kinds = Object.keys(deps.handlers) as JobKind[];
  let running: Promise<void> | null = null;
  let again = false;
  let controller = new AbortController();

  async function runOne(job: Job): Promise<'ok' | 'failed' | 'stop'> {
    const handler = deps.handlers[job.kind];
    if (!handler) return 'stop';
    // Prolonge le verrou pendant une longue tâche (transcription d'un long audio).
    const timer = setInterval(() => void renew(job.id, deps.owner, now(), leaseMs), leaseMs / 2);
    try {
      await handler(job, { signal: controller.signal });
      await complete(job.id, deps.owner);
      return 'ok';
    } catch (err) {
      const failure = toFailure(err);
      const plan = retryPlan(failure, job.attempts);
      await fail(job.id, deps.owner, failure, now());
      deps.log(
        failure.kind === 'offline' || failure.kind === 'no-key' ? 'info' : 'warn',
        `${job.kind} ${job.targetId} : ${failure.kind}${plan.giveUp ? ', abandon' : `, nouvel essai dans ${Math.round(plan.delayMs / 1000)} s`}`,
        failure.message,
      );
      if (plan.giveUp) await deps.onGiveUp?.(job, failure);
      return failure.kind === 'aborted' ? 'stop' : 'failed';
    } finally {
      clearInterval(timer);
    }
  }

  async function loop(): Promise<void> {
    do {
      again = false;
      for (let i = 0; i < MAX_PER_DRAIN; i++) {
        if (controller.signal.aborted) return;
        const job = await claimNext(deps.owner, { now: now(), leaseMs, kinds });
        if (!job) break;
        if ((await runOne(job)) === 'stop') return;
      }
    } while (again);
  }

  return {
    drain() {
      if (running) {
        again = true;
        return running;
      }
      if (controller.signal.aborted) controller = new AbortController();
      running = loop()
        .catch((err: unknown) => deps.log('error', 'File d’attente bloquée', err))
        .finally(() => {
          running = null;
        });
      return running;
    },
    abort() {
      controller.abort(new AIError('aborted'));
    },
    get busy() {
      return running !== null;
    },
  };
}
