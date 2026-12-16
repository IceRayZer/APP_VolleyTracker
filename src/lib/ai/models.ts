import type { AITask, ProviderId } from './types';

/**
 * Modèles par défaut, dans l'ordre de préférence. Au test de la clé, l'app regarde la liste
 * des modèles réellement accessibles et garde le premier disponible pour chaque tâche.
 * Un réglage avancé permet d'imposer un autre nom sans redéployer l'app.
 */

const GEMINI_FLASH = [
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
];
const GEMINI_LITE = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

const GROQ_LARGE = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile'];
const GROQ_LIGHT = ['qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

export const MODEL_PREFERENCES: Record<ProviderId, Record<AITask, string[]>> = {
  gemini: {
    coach: GEMINI_FLASH,
    analyse: [...GEMINI_LITE, ...GEMINI_FLASH],
    synthese: GEMINI_FLASH,
    programme: GEMINI_FLASH,
  },
  groq: {
    coach: GROQ_LARGE,
    analyse: GROQ_LIGHT,
    synthese: GROQ_LARGE,
    programme: GROQ_LARGE,
  },
};

export const TASKS: AITask[] = ['coach', 'analyse', 'synthese', 'programme'];

export const TASK_LABELS: Record<AITask, string> = {
  coach: 'Coach',
  analyse: 'Analyse des notes',
  synthese: 'Synthèse',
  programme: 'Programme',
};

export function defaultModel(provider: ProviderId, task: AITask): string {
  return MODEL_PREFERENCES[provider][task][0] ?? '';
}

/** Pour chaque tâche, le premier modèle préféré qui figure dans la liste accessible. */
export function resolveModels(
  provider: ProviderId,
  available: string[],
): Partial<Record<AITask, string>> {
  const set = new Set(available);
  const out: Partial<Record<AITask, string>> = {};
  for (const task of TASKS) {
    const hit = MODEL_PREFERENCES[provider][task].find((m) => set.has(m));
    if (hit) out[task] = hit;
  }
  return out;
}

export function pickModel(
  provider: ProviderId,
  task: AITask,
  overrides: Partial<Record<AITask, string>>,
  resolved: Partial<Record<AITask, string>>,
): string {
  return overrides[task] ?? resolved[task] ?? defaultModel(provider, task);
}
