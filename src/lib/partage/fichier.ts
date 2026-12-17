import { log } from '../log/techlog';

/** Le fichier, si ce navigateur sait le passer au menu Partager (Android, iPhone) ; sinon null. */
export function fichierPartageable(blob: Blob, nom: string): File | null {
  const fichier = new File([blob], nom, { type: blob.type || 'application/octet-stream' });
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [fichier] }) ? fichier : null;
}

/** Ouvre le menu Partager. Fermer le menu n'est pas une erreur. */
export async function partager(donnees: ShareData, zone: string): Promise<'ok' | 'annule' | 'erreur'> {
  try {
    await navigator.share(donnees);
    return 'ok';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'annule';
    void log('warn', zone, 'Partage impossible', err);
    return 'erreur';
  }
}

export function peutPartagerUnLien(): boolean {
  return typeof navigator.share === 'function';
}

/** Lance le téléchargement d'un fichier déjà prêt (adresse blob:). */
export function telecharger(url: string, nom: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.click();
}
