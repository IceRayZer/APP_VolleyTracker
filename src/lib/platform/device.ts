import { log } from '../log/techlog';
import { observable, useObservable } from '../store/observable';

/** Ce que l'app sait de l'appareil : installée ou non, iPhone ou Android, stockage. */

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
}

export function platform(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  // Les iPad récents se présentent comme un Mac : on regarde l'écran tactile.
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Proposition d'installation de Chrome/Edge, gardée pour le bon moment. */
const installPrompt = observable<BeforeInstallPromptEvent | null>(null);
export const installedStore = observable<boolean>(isStandalone());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    installPrompt.set(ev as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    installPrompt.set(null);
    installedStore.set(true);
    void log('info', 'installation', 'App installée sur l’appareil');
  });
}

export function useInstallPrompt(): {
  canPrompt: boolean;
  installed: boolean;
  prompt: () => Promise<boolean>;
} {
  const ev = useObservable(installPrompt);
  const installed = useObservable(installedStore);
  return {
    canPrompt: ev !== null,
    installed,
    async prompt() {
      if (!ev) return false;
      await ev.prompt();
      const choice = await ev.userChoice;
      installPrompt.set(null);
      return choice.outcome === 'accepted';
    },
  };
}

export interface StorageInfo {
  persisted: boolean | null;
  usage?: number;
  quota?: number;
}

export async function storageInfo(): Promise<StorageInfo> {
  const s = navigator.storage;
  if (!s) return { persisted: null };
  const [persisted, estimate] = await Promise.all([
    s.persisted ? s.persisted() : Promise.resolve(null),
    s.estimate ? s.estimate() : Promise.resolve(undefined),
  ]);
  return {
    persisted,
    ...(estimate?.usage === undefined ? {} : { usage: estimate.usage }),
    ...(estimate?.quota === undefined ? {} : { quota: estimate.quota }),
  };
}

/** Demande au navigateur de ne pas effacer les données de l'app (important sur iPhone). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    const granted = await navigator.storage.persist();
    void log('info', 'stockage', granted ? 'Stockage persistant accordé' : 'Stockage persistant refusé');
    return granted;
  } catch (err) {
    void log('warn', 'stockage', 'Demande de stockage persistant impossible', err);
    return null;
  }
}

export function formatBytes(n: number | undefined): string {
  if (n === undefined) return 'inconnu';
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} Mo`;
  return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} Go`;
}
