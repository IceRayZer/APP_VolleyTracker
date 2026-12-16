import type { ProviderId } from './types';

export type AIErrorKind =
  | 'no-key'
  | 'locked'
  | 'offline'
  | 'auth'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'server'
  | 'model-not-found'
  | 'bad-request'
  | 'blocked'
  | 'invalid-output'
  | 'aborted';

const MESSAGES: Record<AIErrorKind, string> = {
  'no-key': 'Aucune clé IA enregistrée.',
  locked: 'Tes clés IA sont verrouillées.',
  offline: 'Pas de réseau pour le moment.',
  auth: 'La clé IA est refusée (invalide ou désactivée).',
  quota: 'Quota gratuit atteint pour le moment.',
  timeout: 'L’IA a mis trop de temps à répondre.',
  network: 'Connexion impossible au service IA.',
  server: 'Le service IA a un souci de son côté.',
  'model-not-found': 'Ce modèle n’existe pas ou n’est pas accessible avec ta clé.',
  'bad-request': 'La demande a été refusée par le service IA.',
  blocked: 'La réponse a été bloquée par les filtres du service IA.',
  'invalid-output': 'La réponse de l’IA n’avait pas le bon format.',
  aborted: 'Demande annulée.',
};

export class AIError extends Error {
  readonly kind: AIErrorKind;
  readonly provider?: ProviderId;
  readonly status?: number;
  /** Délai conseillé par le service avant de réessayer, en millisecondes. */
  readonly retryAfterMs?: number;

  constructor(
    kind: AIErrorKind,
    opts: { provider?: ProviderId; status?: number; retryAfterMs?: number; detail?: string } = {},
  ) {
    super(opts.detail ? `${MESSAGES[kind]} (${opts.detail})` : MESSAGES[kind]);
    this.name = 'AIError';
    this.kind = kind;
    if (opts.provider !== undefined) this.provider = opts.provider;
    if (opts.status !== undefined) this.status = opts.status;
    if (opts.retryAfterMs !== undefined) this.retryAfterMs = opts.retryAfterMs;
  }

  /** Message court en français, pour l'écran. */
  get friendly(): string {
    return MESSAGES[this.kind];
  }

  /** Vaut-il la peine de réessayer le même fournisseur un peu plus tard ? */
  get retriable(): boolean {
    if (this.kind === 'quota') return (this.retryAfterMs ?? 0) <= 20_000;
    return this.kind === 'timeout' || this.kind === 'server' || this.kind === 'network';
  }
}

/** Convertit un statut HTTP en type d'erreur. */
export function kindFromStatus(status: number): AIErrorKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'model-not-found';
  if (status === 408) return 'timeout';
  if (status === 429) return 'quota';
  if (status >= 500) return 'server';
  return 'bad-request';
}
