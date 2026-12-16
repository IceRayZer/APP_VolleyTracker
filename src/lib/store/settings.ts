import { z } from 'zod';
import { db } from './db';
import { observable, useObservable } from './observable';

/** Réglages de l'app, validés au chargement : une valeur abîmée revient à sa valeur par défaut. */

const modelOverrides = z
  .object({
    coach: z.string().trim().min(1).optional(),
    analyse: z.string().trim().min(1).optional(),
    synthese: z.string().trim().min(1).optional(),
    programme: z.string().trim().min(1).optional(),
  })
  .catch({});

export const settingsSchema = z.object({
  onboardingDone: z.boolean().catch(false),
  theme: z.enum(['dark', 'light']).catch('dark'),
  textSize: z.enum(['normal', 'large', 'xlarge']).catch('normal'),
  /** Noms de modèles imposés à la main (réglage avancé), si Google ou Groq en renomme un. */
  modelOverrides: z
    .object({ gemini: modelOverrides, groq: modelOverrides })
    .catch({ gemini: {}, groq: {} }),
  /** Modèles trouvés automatiquement au dernier test de la clé. */
  resolvedModels: z
    .object({ gemini: modelOverrides, groq: modelOverrides })
    .catch({ gemini: {}, groq: {} }),
});

export type Settings = z.infer<typeof settingsSchema>;
export type ModelTask = keyof Settings['modelOverrides']['gemini'];

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

export const settingsStore = observable<Settings>(DEFAULT_SETTINGS);

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const rec = await db.kv.get(KEY);
  const parsed = settingsSchema.parse(rec?.value ?? {});
  settingsStore.set(parsed);
  return parsed;
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = settingsSchema.parse({ ...settingsStore.get(), ...patch });
  settingsStore.set(next);
  await db.kv.put({ key: KEY, value: next, updatedAt: Date.now() });
  return next;
}

export function useSettings(): Settings {
  return useObservable(settingsStore);
}
