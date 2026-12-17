import { useEffect, useState } from 'react';
import { log } from '../lib/log/techlog';
import { fichierPartageable, partager, telecharger } from '../lib/partage/fichier';
import { lienApp } from '../lib/partage/invitation';
import { contenuRecap, imageRecap, type PeriodeRecap } from '../lib/partage/recap';
import type { Recap } from '../lib/synthese/calcul';
import { CrossIcon, DownloadIcon, ImageIcon, ShareIcon } from './icons';
import { Button, Card } from './ui';

interface Image {
  url: string;
  nom: string;
  fichier: File | null;
}

/**
 * « Partager mon récap » : l'image est d'abord montrée, puis envoyée par le menu Partager (ou
 * téléchargée sur ordinateur). Seulement des chiffres et des sujets, jamais le texte des notes.
 */
export function PartageRecap({ r, periode }: { r: Recap; periode: PeriodeRecap }) {
  const [image, setImage] = useState<Image | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);

  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.url);
    },
    [image],
  );
  // Une autre semaine ou un autre mois : l'aperçu ne correspond plus.
  useEffect(() => setImage(null), [r.du, r.au]);

  const creer = async () => {
    setOccupe(true);
    setErreur(false);
    try {
      const c = contenuRecap(r, periode);
      const blob = await imageRecap(c, lienApp());
      setImage({ url: URL.createObjectURL(blob), nom: c.nomFichier, fichier: fichierPartageable(blob, c.nomFichier) });
    } catch (err) {
      setErreur(true);
      void log('warn', 'partage', 'Image du récap impossible', err);
    } finally {
      setOccupe(false);
    }
  };

  if (!image) {
    return (
      <div className="flex flex-col gap-2">
        <Button className="self-start" disabled={occupe} onClick={() => void creer()}>
          <ImageIcon size={18} /> {occupe ? 'Image en cours…' : 'Partager mon récap'}
        </Button>
        {erreur ? <p className="m-0 text-sm text-danger">L’image n’a pas pu être créée. Le détail est dans le journal technique.</p> : null}
      </div>
    );
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[15px] font-semibold">Ton récap en image</span>
        <button type="button" aria-label="Fermer l’aperçu" className="flex min-h-11 min-w-11 items-center justify-center text-muted" onClick={() => setImage(null)}>
          <CrossIcon size={18} />
        </button>
      </div>
      <img src={image.url} alt="Aperçu du récap à partager" className="w-full rounded-xl border border-line" data-testid="apercu-recap" />
      <p className="m-0 text-sm text-muted">Seulement des chiffres et des sujets : le texte de tes notes n’y est pas.</p>
      <div className="flex flex-wrap items-center gap-3">
        {image.fichier ? (
          <Button variant="primary" onClick={() => void partager({ files: [image.fichier!], title: 'Mon récap de volley' }, 'partage')}>
            <ShareIcon size={18} /> Envoyer l’image
          </Button>
        ) : (
          <Button variant="primary" onClick={() => telecharger(image.url, image.nom)}>
            <DownloadIcon size={18} /> Télécharger l’image
          </Button>
        )}
        {image.fichier ? (
          <a href={image.url} download={image.nom} className="text-sm font-semibold text-info-text underline underline-offset-2">
            Ou la télécharger
          </a>
        ) : null}
      </div>
    </Card>
  );
}
