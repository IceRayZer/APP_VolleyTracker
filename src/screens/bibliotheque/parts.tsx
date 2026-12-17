import { href } from '../../app/router';
import { AlertIcon, CheckIcon, LibraryIcon } from '../../components/icons';
import { cx } from '../../components/ui';
import { DOMAINE_COURT, ligneFiche, MATERIEL_LABELS } from '../../lib/base/labels';
import { urlMedia } from '../../lib/base/load';
import type { Avis } from '../../lib/base/relecture';
import type { Fiche } from '../../lib/data/schemas';
import { SUJET_LABELS } from '../../lib/data/vocab';
import { fold } from '../../lib/journal/text';

/** Briques communes de la Bibliothèque : vignette, carte de fiche, recherche. */

export function Vignette({ fiche, size = 56 }: { fiche: Fiche; size?: number }) {
  const image = fiche.medias.find((m) => m.kind === 'image');
  if (image && image.kind === 'image') {
    return (
      <img
        src={urlMedia(image.url)}
        alt=""
        loading="lazy"
        width={size}
        height={size}
        className="shrink-0 rounded-xl bg-surface-2 object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted"
      style={{ width: size, height: size }}
    >
      <LibraryIcon size={22} />
    </span>
  );
}

export function AvisPastille({ avis }: { avis: Avis | undefined }) {
  if (avis?.avis === 'juste') {
    return (
      <span title="Juste" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ok-soft text-ok">
        <CheckIcon size={16} />
        <span className="sr-only">Relue : juste</span>
      </span>
    );
  }
  if (avis?.avis === 'a-revoir') {
    return (
      <span title="À revoir" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-warn-soft text-warn">
        <AlertIcon size={16} />
        <span className="sr-only">Relue : à revoir</span>
      </span>
    );
  }
  return (
    <span title="À relire" className="flex h-7 w-7 shrink-0 items-center justify-center">
      <span className="h-2.5 w-2.5 rounded-full bg-accent" />
      <span className="sr-only">À relire</span>
    </span>
  );
}

export function FicheCard({
  fiche,
  avis,
  relecture,
  chemin = [],
  note,
}: {
  fiche: Fiche;
  avis: Avis | undefined;
  relecture: boolean;
  chemin?: string[];
  /** Petite mention à droite (proximité de sens, par exemple). */
  note?: string;
}) {
  return (
    <a
      href={href('bibliotheque', ...chemin, 'fiche', fiche.id)}
      data-testid="carte-fiche"
      className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-text no-underline hover:bg-surface-2/60"
    >
      <Vignette fiche={fiche} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] leading-snug font-semibold">{fiche.titre}</span>
        <span className="truncate text-[13px] text-muted">{ligneFiche(fiche)}</span>
      </span>
      {note ? <span className="shrink-0 text-xs text-muted">{note}</span> : null}
      {relecture ? <AvisPastille avis={avis} /> : null}
    </a>
  );
}

/** Texte où chercher : titre, résumé, gestes, muscles, matériel et domaine. */
export function texteRecherche(f: Fiche): string {
  return fold(
    [
      f.titre,
      f.resume,
      f.objectif ?? '',
      DOMAINE_COURT[f.domaine],
      ...f.gestes.map((g) => SUJET_LABELS[g]),
      ...f.muscles,
      ...f.materiel.map((m) => MATERIEL_LABELS[m]),
    ].join(' '),
  );
}

export function correspond(f: Fiche, recherche: string): boolean {
  const mots = fold(recherche).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return true;
  const texte = texteRecherche(f);
  return mots.every((m) => texte.includes(m));
}

export function Section({ titre, children, className }: { titre: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx('flex flex-col gap-2.5', className)} aria-label={titre}>
      <h3 className="m-0 text-xs font-semibold tracking-[0.06em] text-muted uppercase">{titre}</h3>
      {children}
    </section>
  );
}
