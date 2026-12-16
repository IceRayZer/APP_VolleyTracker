import { computeMode } from '../ai/gateway';
import { ai } from '../ai';
import { onlineStore } from '../platform/online';
import { formatBytes, isStandalone, platform, storageInfo } from '../platform/device';
import { secretsStore } from '../store/secrets';
import { settingsStore } from '../store/settings';
import { formatEntry, recentLogs } from './techlog';

/** Rapport à copier pour déboguer depuis le téléphone. Aucune clé n'y figure. */
export async function buildReport(): Promise<string> {
  const [storage, logs] = await Promise.all([storageInfo(), recentLogs(100)]);
  const secrets = secretsStore.get();
  const settings = settingsStore.get();
  const mode = computeMode({
    online: onlineStore.get(),
    keys: { gemini: secrets.keys.gemini.state, groq: secrets.keys.groq.state },
    cooldowns: ai.cooldowns.get(),
    now: Date.now(),
  });
  const lines = [
    'Rapport VolleyTracker',
    `Version : ${__APP_VERSION__} (${__COMMIT__}), construite le ${__BUILD_DATE__}`,
    `Date : ${new Date().toISOString()}`,
    `Appareil : ${platform()}, ${isStandalone() ? 'app installée' : 'dans le navigateur'}`,
    `Navigateur : ${navigator.userAgent}`,
    `Réseau : ${onlineStore.get() ? 'en ligne' : 'hors ligne'}`,
    `Stockage : ${formatBytes(storage.usage)} utilisés sur ${formatBytes(storage.quota)}, persistant : ${
      storage.persisted === null ? 'inconnu' : storage.persisted ? 'oui' : 'non'
    }`,
    `IA : ${mode.label} ; Gemini ${secrets.keys.gemini.state}, Groq ${secrets.keys.groq.state}, verrou ${
      secrets.lockEnabled ? 'activé' : 'non'
    }`,
    `Modèles auto : ${JSON.stringify(settings.resolvedModels)} ; imposés : ${JSON.stringify(settings.modelOverrides)}`,
    '',
    `Journal technique (${logs.length} dernières entrées) :`,
    ...logs.map(formatEntry),
  ];
  return lines.join('\n');
}
