import { AIError, kindFromStatus } from './errors';
import type { ProviderId } from './types';

/** Lit un corps d'erreur JSON sans jamais planter. */
export async function readErrorBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Convertit un échec de fetch (réseau, délai, annulation) en AIError. */
export function fetchFailure(err: unknown, provider: ProviderId, signal: AbortSignal): AIError {
  if (err instanceof AIError) return err;
  if (signal.aborted) {
    const reason: unknown = signal.reason;
    const isTimeout = reason instanceof DOMException && reason.name === 'TimeoutError';
    return new AIError(isTimeout ? 'timeout' : 'aborted', { provider });
  }
  return new AIError('network', { provider, detail: err instanceof Error ? err.message : undefined });
}

export function httpError(
  provider: ProviderId,
  status: number,
  opts: { retryAfterMs?: number; detail?: string; kind?: ReturnType<typeof kindFromStatus> } = {},
): AIError {
  return new AIError(opts.kind ?? kindFromStatus(status), {
    provider,
    status,
    ...(opts.retryAfterMs === undefined ? {} : { retryAfterMs: opts.retryAfterMs }),
    ...(opts.detail === undefined ? {} : { detail: opts.detail }),
  });
}

/** « 34s », « 1.5s » ou « 2m59.56s » vers des millisecondes. */
export function parseDuration(text: string | null | undefined): number | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const re = /(\d+(?:\.\d+)?)(h|ms|m|s)/g;
  let total = 0;
  let found = false;
  for (const m of trimmed.matchAll(re)) {
    found = true;
    const n = Number(m[1]);
    const unit = m[2];
    total += unit === 'h' ? n * 3_600_000 : unit === 'm' ? n * 60_000 : unit === 's' ? n * 1000 : n;
  }
  return found ? Math.round(total) : undefined;
}

/** Les quotas journaliers gratuits repartent à minuit, heure du Pacifique. */
export function msUntilPacificMidnight(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const elapsed = (get('hour') * 3600 + get('minute') * 60 + get('second')) * 1000;
  return Math.max(60_000, 86_400_000 - elapsed);
}
