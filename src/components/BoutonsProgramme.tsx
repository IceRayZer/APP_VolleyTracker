import { useState } from 'react';
import type { Fiche } from '../lib/data/schemas';
import { log } from '../lib/log/techlog';
import { basculerEcartee, basculerFavori, useFicheUser } from '../lib/store/ficheUser';
import { CheckIcon, CrossIcon, ProgrammeIcon } from './icons';
import { Button, cx } from './ui';

/**
 * « Ajouter à mon programme » et « Pas pour moi » : les favoris passent devant dans les séances
 * composées par le Programme, les fiches écartées n'y reviennent plus.
 */
export function BoutonsProgramme({ fiche, compact = false }: { fiche: Fiche; compact?: boolean }) {
  const u = useFicheUser(fiche.id);
  const [occupe, setOccupe] = useState(false);
  if (u === undefined) return null;
  const favori = u?.favoriLe !== undefined;
  const ecartee = u?.ecarteeLe !== undefined;
  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true);
    try {
      await f();
    } catch (err) {
      void log('error', 'programme', 'Préférence de fiche non enregistrée', err);
    } finally {
      setOccupe(false);
    }
  };
  const taille = compact ? 'min-h-11 px-3 text-sm' : '';
  return (
    <div className={cx('flex flex-wrap gap-2', compact && 'px-1')} data-testid="boutons-programme">
      <Button
        variant="secondary"
        className={cx(taille, favori && 'border-ok text-ok')}
        aria-pressed={favori}
        disabled={occupe}
        onClick={() => void agir(() => basculerFavori(fiche, !favori))}
      >
        {favori ? <CheckIcon size={18} /> : <ProgrammeIcon size={18} />} {favori ? 'Dans mon programme' : 'Ajouter à mon programme'}
      </Button>
      <Button variant="ghost" className={taille} aria-pressed={ecartee} disabled={occupe} onClick={() => void agir(() => basculerEcartee(fiche, !ecartee))}>
        <CrossIcon size={16} /> {ecartee ? 'Écartée : la remettre' : 'Pas pour moi'}
      </Button>
    </div>
  );
}
