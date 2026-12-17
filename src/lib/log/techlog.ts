import { db, type LogEntry, type LogLevel } from '../store/db';
import { observable } from '../store/observable';

/**
 * Journal technique local : erreurs IA, échecs, état du stockage.
 * Il reste sur l'appareil ; « Copier le rapport » permet de déboguer depuis le téléphone.
 * Les clés et jetons sont masqués avant d'être écrits.
 */

export const MAX_ENTRIES = 500;

/** Incrémenté à chaque écriture, pour rafraîchir l'écran des réglages. */
export const logVersion = observable(0);

const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{10,}/g,
  /gsk_[0-9A-Za-z]{10,}/g,
  /gh[pousr]_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /(Bearer\s+)[^\s"']+/gi,
  /(key=)[^&\s"']+/gi,
  /(x-goog-api-key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
];

export function redact(text: string): string {
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (match, prefix?: string) =>
      typeof prefix === 'string' && match.startsWith(prefix) ? `${prefix}[masqué]` : '[masqué]',
    );
  }
  return out;
}

function stringify(detail: unknown): string | undefined {
  if (detail === undefined) return undefined;
  if (detail instanceof Error) return `${detail.name}: ${detail.message}`;
  if (typeof detail === 'string') return detail;
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}

export async function log(
  level: LogLevel,
  area: string,
  message: string,
  detail?: unknown,
): Promise<void> {
  const raw = stringify(detail);
  const entry: LogEntry = {
    at: Date.now(),
    level,
    area,
    message: redact(message),
    ...(raw === undefined ? {} : { detail: redact(raw).slice(0, 2000) }),
  };
  try {
    await db.logs.add(entry);
    const count = await db.logs.count();
    if (count > MAX_ENTRIES) {
      const extra = await db.logs.orderBy('id').limit(count - MAX_ENTRIES).primaryKeys();
      await db.logs.bulkDelete(extra);
    }
  } catch {
    // Le journal ne doit jamais faire planter l'app (stockage plein, navigation privée…).
  } finally {
    logVersion.set((v) => v + 1);
  }
}

export async function recentLogs(limit = 100): Promise<LogEntry[]> {
  return db.logs.orderBy('id').reverse().limit(limit).toArray();
}

export async function clearLogs(): Promise<void> {
  await db.logs.clear();
  logVersion.set((v) => v + 1);
}

export function formatEntry(e: LogEntry): string {
  const when = new Date(e.at).toISOString().replace('T', ' ').slice(0, 19);
  return `${when} [${e.level}] ${e.area} : ${e.message}${e.detail ? ` (${e.detail})` : ''}`;
}

let handlersInstalled = false;

export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;
  window.addEventListener('error', (ev) => {
    void log('error', 'app', ev.message || 'Erreur inattendue', `${ev.filename}:${ev.lineno}`);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    void log('error', 'app', 'Promesse rejetée sans traitement', ev.reason);
  });
}
