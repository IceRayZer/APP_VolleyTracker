import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { log } from '../lib/log/techlog';
import { RefreshIcon } from './icons';
import { Button } from './ui';

const HOUR = 60 * 60 * 1000;

/**
 * Mises à jour sans surprise : « Nouvelle version disponible », rechargement seulement
 * avec ton accord. Vérifie toutes les heures quand l'app reste ouverte.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => {
        if (navigator.onLine) void registration.update();
      }, HOUR);
    },
    onRegisterError(error) {
      void log('error', 'mise-a-jour', 'Service worker non enregistré', error);
    },
  });
  const [toast, setToast] = useState(false);

  useEffect(() => {
    if (!offlineReady) return;
    void log('info', 'hors-ligne', 'App prête à marcher hors ligne');
    setToast(true);
    const t = setTimeout(() => {
      setToast(false);
      setOfflineReady(false);
    }, 4000);
    return () => clearTimeout(t);
  }, [offlineReady, setOfflineReady]);

  if (needRefresh) {
    return (
      <div className="fixed inset-x-0 bottom-[88px] z-50 px-4" role="alertdialog" aria-label="Nouvelle version">
        <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3 shadow-xl">
          <RefreshIcon size={20} className="shrink-0 text-accent-ink" />
          <span className="flex-1 text-sm">Nouvelle version disponible.</span>
          <Button variant="ghost" className="min-h-11 px-2" onClick={() => setNeedRefresh(false)}>
            Plus tard
          </Button>
          <Button variant="primary" className="min-h-11" onClick={() => void updateServiceWorker(true)}>
            Recharger
          </Button>
        </div>
      </div>
    );
  }
  if (toast) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-[88px] z-50 px-4" role="status">
        <div className="mx-auto max-w-xs rounded-full bg-surface-2 px-4 py-2.5 text-center text-sm shadow-xl">
          L’app est prête à marcher hors ligne.
        </div>
      </div>
    );
  }
  return null;
}
