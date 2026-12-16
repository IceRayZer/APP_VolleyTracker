import type { ProviderId } from '../store/db';

export type { ProviderId };

/** Ce pour quoi on appelle l'IA : chaque tâche a son modèle (réglable). */
export type AITask = 'coach' | 'analyse' | 'synthese' | 'programme';

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AIRequest {
  task: AITask;
  system?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  /** Demande une réponse JSON conforme à ce schéma (JSON Schema). */
  json?: { name: string; schema: Record<string, unknown> };
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface AIResult {
  text: string;
  provider: ProviderId;
  model: string;
  ms: number;
}

/** Un fournisseur d'IA branché sur la porte d'entrée unique. */
export interface AIProvider {
  id: ProviderId;
  label: string;
  generate(args: { key: string; model: string; request: AIRequest; signal: AbortSignal }): Promise<string>;
  listModels(args: { key: string; signal: AbortSignal }): Promise<string[]>;
}
