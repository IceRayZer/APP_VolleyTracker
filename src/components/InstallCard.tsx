import { useEffect, useState } from 'react';
import { platform, requestPersistentStorage, storageInfo, useInstallPrompt } from '../lib/platform/device';
import { CheckIcon, DownloadIcon, ShareIcon } from './icons';
import { Button } from './ui';

/** Installer l'app sur l'écran d'accueil, selon l'appareil. */
export function InstallCard() {
  const { canPrompt, installed, prompt } = useInstallPrompt();
  const os = platform();
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    void storageInfo().then((s) => setPersisted(s.persisted));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {installed ? (
        <p className="m-0 flex items-center gap-2 text-[15px] text-ok">
          <CheckIcon size={20} /> L’app est installée sur cet appareil.
        </p>
      ) : canPrompt ? (
        <>
          <p className="m-0 text-[15px] leading-relaxed text-soft">
            Une icône sur ton écran d’accueil, l’app en plein écran, et elle marche en mode avion.
          </p>
          <Button variant="primary" className="self-start" onClick={() => void prompt()}>
            <DownloadIcon size={18} /> Installer l’application
          </Button>
        </>
      ) : os === 'ios' ? (
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-snug text-soft">
          <li>
            Dans Safari, touche <ShareIcon size={16} className="inline align-[-3px]" /> Partager.
          </li>
          <li>Choisis « Sur l’écran d’accueil », puis « Ajouter ».</li>
          <li>Ouvre ensuite VolleyTracker depuis son icône.</li>
        </ol>
      ) : os === 'android' ? (
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          Dans Chrome, ouvre le menu ⋮ puis « Installer l’application » (ou « Ajouter à l’écran d’accueil »).
        </p>
      ) : (
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          Dans Chrome ou Edge, clique sur l’icône d’installation à droite de la barre d’adresse.
        </p>
      )}
      {os === 'ios' && !installed ? (
        <p className="m-0 text-sm leading-snug text-accent-text">
          Sur iPhone, Safari peut effacer les données d’un site qui n’est pas sur l’écran d’accueil : installe l’app
          avant d’y mettre ton journal.
        </p>
      ) : null}
      {persisted === false ? (
        <Button
          className="self-start"
          onClick={() => void requestPersistentStorage().then((g) => setPersisted(g))}
        >
          Protéger mes données contre l’effacement
        </Button>
      ) : persisted ? (
        <p className="m-0 flex items-center gap-2 text-sm text-ok">
          <CheckIcon size={16} /> Stockage protégé : le navigateur ne l’effacera pas pour faire de la place.
        </p>
      ) : null}
    </div>
  );
}
