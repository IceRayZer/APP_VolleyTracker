import { useEffect, useState } from 'react';
import { href } from '../../app/router';
import { CheckIcon, PlayIcon, TrashIcon } from '../../components/icons';
import { Button, Chip, Eyebrow, LinkButton } from '../../components/ui';
import { isoDay, jourEnClair } from '../../lib/data/dates';
import type { Seance } from '../../lib/data/schemas';
import { dureePrevueMin, itemsDe } from '../../lib/seance/deroule';
import { seances } from '../../lib/store/entities';
import { useLiveQuery } from '../../lib/store/live';

/** Tes séances : celles à faire (du Coach, du Programme ou de toi), puis les dernières faites. */

const ORIGINE: Record<Seance['origine'], string> = { coach: 'Coach', programme: 'Programme', moi: 'Moi' };

export function trierSeances(toutes: Seance[]): { aFaire: Seance[]; faites: Seance[] } {
  const aFaire = toutes.filter((s) => s.statut === 'prevue').sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const faites = toutes
    .filter((s) => s.statut === 'faite')
    .sort((a, b) => (b.faiteLe ?? b.updatedAt) - (a.faiteLe ?? a.updatedAt))
    .slice(0, 5);
  return { aFaire, faites };
}

function CarteSeance({ seance }: { seance: Seance }) {
  const [confirmer, setConfirmer] = useState(false);
  useEffect(() => {
    if (!confirmer) return;
    const t = setTimeout(() => setConfirmer(false), 4000);
    return () => clearTimeout(t);
  }, [confirmer]);
  const items = itemsDe(seance);
  const faits = items.filter((i) => i.fait).length;
  const min = dureePrevueMin(seance);
  const faite = seance.statut === 'faite';
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="carte-seance">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[16px] leading-snug font-semibold">{seance.titre}</span>
          <span className="text-sm text-muted">
            {faite ? `Faite ${jourEnClair(isoDay(seance.faiteLe ?? seance.updatedAt))}` : jourEnClair(seance.date)} · {items.length} exercice
            {items.length > 1 ? 's' : ''}
            {min ? ` · ${min} min` : ''}
            {!faite && faits ? ` · ${faits} fait${faits > 1 ? 's' : ''}` : ''}
          </span>
        </div>
        <Chip tone={faite ? 'ok' : 'neutral'}>{faite ? 'Faite' : ORIGINE[seance.origine]}</Chip>
      </div>
      <div className="flex flex-wrap gap-2">
        <LinkButton variant={faite ? 'secondary' : 'primary'} href={href('seance', seance.id)} className="min-h-11">
          {faite ? <CheckIcon size={18} /> : <PlayIcon size={18} />} {faite ? 'Refaire' : faits ? 'Reprendre' : 'Lancer'}
        </LinkButton>
        {!faite ? (
          <Button variant="ghost" className="min-h-11 text-sm" onClick={() => (confirmer ? void seances.remove(seance.id) : setConfirmer(true))}>
            <TrashIcon size={16} /> {confirmer ? 'Toucher encore pour supprimer' : 'Supprimer'}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function MesSeances() {
  const toutes = useLiveQuery(() => seances.all(), []);
  if (!toutes) return null;
  const { aFaire, faites } = trierSeances(toutes);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="mes-seances">
      <h2 id="mes-seances" className="m-0 font-display text-xl font-semibold">
        Mes séances
      </h2>
      {aFaire.length === 0 ? (
        <p className="m-0 text-[15px] leading-relaxed text-muted">
          Aucune séance prévue. Demande-en une au{' '}
          <a href={href('coach')} className="font-semibold text-accent-ink underline underline-offset-2">
            Coach
          </a>{' '}
          (« 20 minutes de renfo »), ou touche « Faire maintenant » sur une fiche de la Bibliothèque.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {aFaire.map((s) => (
            <CarteSeance key={s.id} seance={s} />
          ))}
        </ul>
      )}
      {faites.length ? (
        <>
          <Eyebrow>Dernières faites</Eyebrow>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {faites.map((s) => (
              <CarteSeance key={s.id} seance={s} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
