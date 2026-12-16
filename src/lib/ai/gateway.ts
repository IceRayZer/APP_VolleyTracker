import { z } from 'zod';
import type { KeyState } from '../store/secrets';
import { observable, type Observable } from '../store/observable';
import { AIError } from './errors';
import type { AIProvider, AIRequest, AIResult, AITask, ChatMessage, ProviderId } from './types';

/**
 * La porte d'entrée unique vers l'IA. Tous les écrans passent par ici :
 * - essais espacés quand le service sature (429, délai, panne) ;
 * - bascule automatique de Gemini vers Groq ;
 * - réponses structurées vérifiées par Zod, redemandées une fois, puis repli en texte simple ;
 * - erreurs typées, pour que l'app passe en mode dégradé sans jamais planter.
 */

export interface GatewayDeps {
  /** Fournisseurs dans l'ordre de priorité. */
  providers: AIProvider[];
  getKey(provider: ProviderId): string | null;
  keyState(provider: ProviderId): KeyState;
  isOnline(): boolean;
  modelFor(provider: ProviderId, task: AITask): string;
  log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void;
  sleep?(ms: number, signal?: AbortSignal): Promise<void>;
  now?(): number;
  random?(): number;
}

export type StructuredResult<T> =
  | { ok: true; data: T; meta: AIResult }
  | { ok: false; error: AIError; text?: string };

export const MAX_TRIES = 3;
const BACKOFF_MS = [1_000, 3_000];
const DEFAULT_TIMEOUT_MS = 45_000;
/** Pause imposée à un fournisseur après un quota épuisé sans délai indiqué. */
const DEFAULT_COOLDOWN_MS = 60_000;

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new AIError('aborted'));
      },
      { once: true },
    );
  });
}

/** Combine l'annulation demandée par l'écran et le délai maximal. */
function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('Délai dépassé', 'TimeoutError')),
    ms,
  );
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  return controller.signal;
}

function toAIError(err: unknown, provider: ProviderId): AIError {
  if (err instanceof AIError) return err;
  return new AIError('network', { provider, detail: err instanceof Error ? err.message : String(err) });
}

/** Retire les balises ```json éventuelles puis lit le JSON. */
export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return JSON.parse(fenced?.[1] ?? trimmed);
}

function validate<T>(
  text: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = parseJsonLoose(text);
  } catch {
    return { ok: false, reason: 'ce n’est pas du JSON valide' };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  const reason = parsed.error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join('.') || 'racine'} : ${i.message}`)
    .join(' ; ');
  return { ok: false, reason };
}

export interface Gateway {
  generateText(request: AIRequest): Promise<AIResult>;
  generateStructured<T>(request: AIRequest, schema: z.ZodType<T>): Promise<StructuredResult<T>>;
  /** Fin de pause par fournisseur (horodatage), après un quota épuisé. */
  cooldowns: Observable<Partial<Record<ProviderId, number>>>;
  clearCooldowns(): void;
}

export function createGateway(deps: GatewayDeps): Gateway {
  const sleep = deps.sleep ?? defaultSleep;
  const now = deps.now ?? (() => Date.now());
  const random = deps.random ?? Math.random;
  const cooldowns = observable<Partial<Record<ProviderId, number>>>({});

  function pause(provider: ProviderId, ms: number) {
    cooldowns.set((prev) => ({ ...prev, [provider]: now() + ms }));
    deps.log('warn', `${provider} en pause ${Math.round(ms / 1000)} s (quota)`);
  }

  /** Vérifie réseau et clés, et rend les fournisseurs utilisables tout de suite. */
  function usableProviders(): AIProvider[] {
    if (!deps.isOnline()) throw new AIError('offline');
    const withKey = deps.providers.filter((p) => deps.getKey(p.id));
    if (withKey.length === 0) {
      const anyLocked = deps.providers.some((p) => deps.keyState(p.id) === 'locked');
      throw new AIError(anyLocked ? 'locked' : 'no-key');
    }
    const t = now();
    const ready = withKey.filter((p) => (cooldowns.get()[p.id] ?? 0) <= t);
    if (ready.length === 0) {
      const until = Math.min(...withKey.map((p) => cooldowns.get()[p.id] ?? t));
      throw new AIError('quota', { retryAfterMs: Math.max(0, until - t) });
    }
    return ready;
  }

  async function attempt(provider: AIProvider, request: AIRequest): Promise<AIResult> {
    const key = deps.getKey(provider.id);
    if (!key) throw new AIError('no-key', { provider: provider.id });
    const model = deps.modelFor(provider.id, request.task);
    for (let i = 0; ; i++) {
      const signal = withTimeout(request.signal, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const t0 = now();
      try {
        const text = await provider.generate({ key, model, request, signal });
        return { text, provider: provider.id, model, ms: now() - t0 };
      } catch (raw) {
        const err = toAIError(raw, provider.id);
        if (err.kind === 'aborted') throw err;
        if (err.kind === 'quota' && !err.retriable) {
          pause(provider.id, err.retryAfterMs ?? DEFAULT_COOLDOWN_MS);
          throw err;
        }
        if (!err.retriable || i >= MAX_TRIES - 1) {
          if (err.kind === 'quota') pause(provider.id, DEFAULT_COOLDOWN_MS);
          throw err;
        }
        const base = BACKOFF_MS[i] ?? BACKOFF_MS[BACKOFF_MS.length - 1] ?? 1_000;
        const delay = err.retryAfterMs ?? Math.round(base * (0.8 + 0.4 * random()));
        deps.log('warn', `${provider.id} (${model}) : nouvel essai dans ${delay} ms`, err.message);
        await sleep(delay, request.signal);
      }
    }
  }

  async function generateText(request: AIRequest): Promise<AIResult> {
    const providers = usableProviders();
    let last: AIError | undefined;
    for (const provider of providers) {
      try {
        return await attempt(provider, request);
      } catch (raw) {
        const err = toAIError(raw, provider.id);
        if (err.kind === 'aborted') throw err;
        deps.log('error', `${provider.id} a échoué : ${err.kind}`, err.message);
        last = err;
      }
    }
    throw last ?? new AIError('server');
  }

  async function generateStructured<T>(
    request: AIRequest,
    schema: z.ZodType<T>,
  ): Promise<StructuredResult<T>> {
    let providers: AIProvider[];
    try {
      providers = usableProviders();
    } catch (err) {
      return { ok: false, error: toAIError(err, 'gemini') };
    }
    const json = request.json ?? {
      name: 'reponse',
      schema: z.toJSONSchema(schema) as Record<string, unknown>,
    };
    let lastError: AIError | undefined;
    let lastText: string | undefined;
    for (const provider of providers) {
      try {
        let result = await attempt(provider, { ...request, json });
        let checked = validate(result.text, schema);
        if (!checked.ok) {
          deps.log('warn', `${provider.id} : format invalide, je redemande une fois`, checked.reason);
          const retryMessages: ChatMessage[] = [
            ...request.messages,
            { role: 'model', text: result.text },
            {
              role: 'user',
              text: `Ta réponse ne respecte pas le format demandé (${checked.reason}). Renvoie uniquement un JSON valide, conforme au schéma.`,
            },
          ];
          result = await attempt(provider, { ...request, json, messages: retryMessages });
          checked = validate(result.text, schema);
        }
        if (checked.ok) return { ok: true, data: checked.data, meta: result };
        lastText = result.text;
        lastError = new AIError('invalid-output', { provider: provider.id, detail: checked.reason });
        deps.log('error', `${provider.id} : format toujours invalide`, checked.reason);
      } catch (raw) {
        const err = toAIError(raw, provider.id);
        if (err.kind === 'aborted') return { ok: false, error: err };
        deps.log('error', `${provider.id} a échoué : ${err.kind}`, err.message);
        lastError = err;
      }
    }
    return {
      ok: false,
      error: lastError ?? new AIError('server'),
      ...(lastText === undefined ? {} : { text: lastText }),
    };
  }

  return {
    generateText,
    generateStructured,
    cooldowns,
    clearCooldowns: () => cooldowns.set({}),
  };
}

export type AIModeLevel = 'complet' | 'secours' | 'degrade';
export type AIModeReason = 'offline' | 'no-key' | 'locked' | 'quota';

export interface AIMode {
  level: AIModeLevel;
  reason?: AIModeReason;
  label: string;
  detail: string;
}

/** État de l'IA tel que l'écran le montre. */
export function computeMode(args: {
  online: boolean;
  keys: Record<ProviderId, KeyState>;
  cooldowns: Partial<Record<ProviderId, number>>;
  now: number;
}): AIMode {
  const { online, keys, cooldowns, now } = args;
  if (!online) {
    return {
      level: 'degrade',
      reason: 'offline',
      label: 'Hors ligne',
      detail: 'Tout ce que tu fais est gardé sur ton appareil. L’IA reprend au retour du réseau.',
    };
  }
  const paused = (p: ProviderId) => (cooldowns[p] ?? 0) > now;
  const geminiReady = keys.gemini === 'ready' && !paused('gemini');
  const groqReady = keys.groq === 'ready' && !paused('groq');
  if (geminiReady) return { level: 'complet', label: 'IA prête', detail: 'Gemini répond.' };
  if (groqReady) {
    return {
      level: 'secours',
      label: 'IA de secours',
      detail:
        keys.gemini === 'ready'
          ? 'Gemini est en pause (quota) : Groq prend le relais.'
          : 'Seule la clé Groq est disponible.',
    };
  }
  if (keys.gemini === 'locked' || keys.groq === 'locked') {
    return {
      level: 'degrade',
      reason: 'locked',
      label: 'Clé verrouillée',
      detail: 'Tape ton code pour réveiller l’IA. Le reste de l’app marche sans.',
    };
  }
  if (keys.gemini === 'ready' || keys.groq === 'ready') {
    return {
      level: 'degrade',
      reason: 'quota',
      label: 'Quota atteint',
      detail: 'Les quotas gratuits sont épuisés pour le moment. Tes notes attendent sans rien perdre.',
    };
  }
  return {
    level: 'degrade',
    reason: 'no-key',
    label: 'Sans IA',
    detail: 'Ajoute ta clé gratuite dans les réglages pour activer l’IA. Le reste marche déjà.',
  };
}
