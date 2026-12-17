import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { startJournalQueue } from './lib/journal/runtime';
import { installGlobalErrorHandlers, log } from './lib/log/techlog';
import { isStandalone, requestPersistentStorage } from './lib/platform/device';
import { reportIntegrity } from './lib/store/integrity';
import { demarrerSynchroAuto } from './lib/sync/synchro';
import { loadSecrets } from './lib/store/secrets';
import { loadSettings } from './lib/store/settings';
import './index.css';

async function boot() {
  installGlobalErrorHandlers();
  const root = createRoot(document.getElementById('root')!);
  try {
    await Promise.all([loadSettings(), loadSecrets()]);
  } catch (err) {
    // IndexedDB indisponible (navigation privée stricte, stockage plein…) : on le dit clairement.
    console.error(err);
    root.render(
      <div style={{ padding: 24, fontFamily: 'system-ui', color: '#F3F5F9', background: '#0E1726', height: '100%' }}>
        <h1 style={{ fontSize: 22 }}>Stockage indisponible</h1>
        <p style={{ lineHeight: 1.5 }}>
          VolleyTracker garde tes données dans ton navigateur, mais il refuse l’accès au stockage. Sors de la
          navigation privée ou libère de l’espace, puis recharge la page.
        </p>
      </div>,
    );
    return;
  }
  void log('info', 'demarrage', `Version ${__APP_VERSION__} (${__COMMIT__})${isStandalone() ? ', app installée' : ''}`);
  if (isStandalone()) void requestPersistentStorage();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // Transcriptions et analyses en attente : elles repartent toutes seules dès que possible.
  startJournalQueue();
  // Synchronisation par Gist, si tu l'as activée : à l'ouverture, au premier plan, au retour du réseau.
  demarrerSynchroAuto();
  // En tâche de fond : signale dans le journal technique toute donnée qui ne respecte pas le contrat.
  setTimeout(() => void reportIntegrity(), 4_000);
}

void boot();
