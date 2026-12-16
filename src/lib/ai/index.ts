import { useObservable } from '../store/observable';
import { log } from '../log/techlog';
import { onlineStore } from '../platform/online';
import { getKey, secretsStore } from '../store/secrets';
import { settingsStore, updateSettings } from '../store/settings';
import { AIError } from './errors';
import { computeMode, createGateway, type AIMode } from './gateway';
import { gemini } from './gemini';
import { groq } from './groq';
import { pickModel, resolveModels } from './models';
import type { AIProvider, ProviderId } from './types';

export { AIError } from './errors';
export type { AIMode } from './gateway';

/**
 * Les fournisseurs branchés, dans l'ordre de priorité. Pour en ajouter un (OpenRouter,
 * IA de Chrome, modèle local…), il suffit d'écrire son adaptateur et de l'ajouter ici.
 */
export const PROVIDERS: Record<ProviderId, AIProvider> = { gemini, groq };
const ORDER: ProviderId[] = ['gemini', 'groq'];

export const ai = createGateway({
  providers: ORDER.map((id) => PROVIDERS[id]),
  getKey,
  keyState: (p) => secretsStore.get().keys[p].state,
  isOnline: () => onlineStore.get(),
  modelFor: (p, task) => {
    const s = settingsStore.get();
    return pickModel(p, task, s.modelOverrides[p], s.resolvedModels[p]);
  },
  log: (level, message, detail) => void log(level, 'ia', message, detail),
});

export function useAIMode(): AIMode {
  const online = useObservable(onlineStore);
  const secrets = useObservable(secretsStore);
  const cooldowns = useObservable(ai.cooldowns);
  return computeMode({
    online,
    keys: { gemini: secrets.keys.gemini.state, groq: secrets.keys.groq.state },
    cooldowns,
    now: Date.now(),
  });
}

export interface KeyTestResult {
  ok: boolean;
  message: string;
  models?: string[];
}

/**
 * Vérifie une clé avant de l'enregistrer : liste des modèles accessibles, choix automatique
 * du meilleur modèle par tâche, puis une toute petite question.
 */
export async function testKey(provider: ProviderId, key: string): Promise<KeyTestResult> {
  const p = PROVIDERS[provider];
  if (!onlineStore.get()) return { ok: false, message: 'Pas de réseau : réessaie une fois connecté.' };
  try {
    const available = await p.listModels({ key, signal: AbortSignal.timeout(20_000) });
    const resolved = resolveModels(provider, available);
    const s = settingsStore.get();
    await updateSettings({ resolvedModels: { ...s.resolvedModels, [provider]: resolved } });
    const model = pickModel(provider, 'analyse', s.modelOverrides[provider], resolved);
    const text = await p.generate({
      key,
      model,
      request: {
        task: 'analyse',
        messages: [{ role: 'user', text: 'Réponds seulement par le mot : prêt' }],
      },
      signal: AbortSignal.timeout(30_000),
    });
    void log('info', 'ia', `Clé ${provider} testée avec ${model}`, text.slice(0, 40));
    return {
      ok: true,
      message: `La clé marche (modèle ${model}).`,
      models: Object.values(resolved),
    };
  } catch (err) {
    const e = err instanceof AIError ? err : new AIError('network', { provider });
    void log('error', 'ia', `Test de la clé ${provider} échoué : ${e.kind}`, e.message);
    return { ok: false, message: e.friendly };
  }
}
