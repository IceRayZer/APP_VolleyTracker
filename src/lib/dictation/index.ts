import { onlineStore } from '../platform/online';
import { platform } from '../platform/device';
import { getKey, secretsStore } from '../store/secrets';
import { settingsStore } from '../store/settings';
import { createGeminiLiveEngine, DEFAULT_LIVE_MODEL } from './gemini-live';
import { startMic } from './mic';
import type { DictationEngine, EngineId } from './types';
import { VOLLEY_VOCABULARY } from './vocabulary';
import { createWebSpeechEngine, recognitionCtor } from './web-speech';

export * from './types';
export { DEFAULT_LIVE_MODEL };

export const ENGINES: Record<EngineId, DictationEngine> = {
  'gemini-live': createGeminiLiveEngine({
    getKey: () => getKey('gemini'),
    keyLocked: () => secretsStore.get().keys.gemini.state === 'locked',
    isOnline: () => onlineStore.get(),
    model: () => settingsStore.get().dictation.model ?? DEFAULT_LIVE_MODEL,
    mode: () => settingsStore.get().dictation.mode,
    vocabulary: VOLLEY_VOCABULARY,
    mic: startMic,
  }),
  'web-speech': createWebSpeechEngine({ continuous: () => platform() !== 'android' }),
};

export const ENGINE_LABELS: Record<EngineId, string> = {
  'gemini-live': 'Gemini en direct',
  'web-speech': 'Navigateur',
};

/** Le moteur peut-il démarrer maintenant ? Sinon, pourquoi. */
export function engineAvailability(
  id: EngineId,
  ctx: { online: boolean; geminiKey: 'absent' | 'ready' | 'locked' },
): { ok: true } | { ok: false; reason: string; action?: 'reglages' } {
  if (id === 'gemini-live') {
    if (typeof AudioWorkletNode === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return { ok: false, reason: 'Ce navigateur ne permet pas d’enregistrer le micro.' };
    }
    if (ctx.geminiKey === 'absent') return { ok: false, reason: 'Ajoute ta clé Gemini gratuite pour ce moteur.', action: 'reglages' };
    if (ctx.geminiKey === 'locked') return { ok: false, reason: 'Ta clé Gemini est verrouillée.', action: 'reglages' };
    if (!ctx.online) return { ok: false, reason: 'Ce moteur a besoin du réseau.' };
    return { ok: true };
  }
  if (!recognitionCtor()) return { ok: false, reason: 'Ce navigateur n’a pas de dictée intégrée.' };
  if (!ctx.online) return { ok: false, reason: 'Sur téléphone, la dictée du navigateur a besoin du réseau.' };
  return { ok: true };
}
