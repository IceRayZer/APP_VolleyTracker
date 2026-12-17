import { useMemo, useState } from 'react';
import { partager, peutPartagerUnLien } from '../lib/partage/fichier';
import { cheminQr, lienApp, TEXTE_INVITATION, TITRE_INVITATION } from '../lib/partage/invitation';
import { CopyIcon, FriendsIcon, ShareIcon } from './icons';
import { Button } from './ui';

/**
 * Inviter un ami (Réglages) : le lien de l'app, à envoyer ou à faire scanner. Chacun son appareil,
 * chacun son suivi : il n'y a rien à administrer et personne ne voit le journal de l'autre.
 */
export function InviterCard() {
  const lien = useMemo(() => lienApp(), []);
  const qr = useMemo(() => cheminQr(lien), [lien]);
  const [copie, setCopie] = useState<'ok' | 'refus' | null>(null);

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(lien);
      setCopie('ok');
    } catch {
      setCopie('refus');
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="inviter">
      <p className="m-0 flex gap-3 text-[15px] leading-relaxed text-soft">
        <FriendsIcon size={20} className="mt-0.5 shrink-0 text-accent-ink" />
        <span>
          Ton ami ouvre le même lien, installe l’app et crée sa propre clé IA gratuite (ou s’en passe). Son suivi reste sur son téléphone : personne ne voit
          le journal de l’autre, et tu n’as rien à gérer.
        </span>
      </p>
      <figure className="m-0 flex flex-col items-center gap-2">
        <svg
          role="img"
          aria-label={`QR code du lien de l’app : ${lien}`}
          viewBox={`0 0 ${qr.taille} ${qr.taille}`}
          shapeRendering="crispEdges"
          className="h-48 w-48 rounded-xl bg-white"
          data-testid="qr-app"
        >
          <path d={qr.d} fill="#000" />
        </svg>
        <figcaption className="text-center text-sm text-muted">À scanner avec l’appareil photo de son téléphone.</figcaption>
      </figure>
      <p className="m-0 text-center text-sm break-all text-soft" data-testid="lien-app">
        {lien}
      </p>
      <div className="flex flex-wrap gap-2">
        {peutPartagerUnLien() ? (
          <Button variant="primary" onClick={() => void partager({ title: TITRE_INVITATION, text: TEXTE_INVITATION, url: lien }, 'invitation')}>
            <ShareIcon size={18} /> Envoyer le lien
          </Button>
        ) : null}
        <Button onClick={() => void copier()}>
          <CopyIcon size={18} /> Copier le lien
        </Button>
      </div>
      {copie ? (
        <p role="status" className={`m-0 text-sm ${copie === 'ok' ? 'text-ok' : 'text-danger'}`}>
          {copie === 'ok' ? 'Lien copié : colle-le dans un message.' : 'Copie refusée par le navigateur : recopie le lien ci-dessus.'}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-soft">Ce que ton ami fait ensuite</span>
        <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm leading-relaxed text-muted">
          <li>Il ouvre le lien sur son téléphone.</li>
          <li>Il installe l’app : sur Android, menu ⋮ puis « Installer l’application » ; sur iPhone, dans Safari, Partager puis « Sur l’écran d’accueil ».</li>
          <li>L’accueil le guide pour créer sa clé IA gratuite (2 minutes, compte Google, 18 ans et plus). Sans clé, l’app marche en mode sans IA.</li>
        </ol>
      </div>
    </div>
  );
}
